import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Groq from 'groq-sdk';
import { DateTime } from 'luxon';
import { BookingService } from '../booking/booking.service';
import { tools } from './tools';
import { buildSystemPrompt } from './system-prompt';
import { AgentContext, AgentReply, ChatMessage } from './types';
import { Appointment } from '../entities/appointment.entity';
import { Conversation, PendingAction } from '../entities/conversation.entity';
import { ConversationsService } from '../conversations/conversations.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuid(name: string, v: unknown): string {
    if (typeof v !== 'string' || !UUID_RE.test(v)) {
        throw new Error(`${name} must be a UUID`);
    }
    return v;
}
function requireIsoDate(name: string, v: unknown): Date {
    if (typeof v !== 'string') throw new Error(`${name} must be an ISO date string`);
    const d = new Date(v);
    if (isNaN(d.getTime())) throw new Error(`${name} must be a valid ISO date`);
    return d;
}

const MAX_TOOL_ITERATIONS = 6;
const MODEL_CALL_TIMEOUT_MS = 10_000;
const TOTAL_BUDGET_MS = 20_000;

/** "Tuesday 29 December, 09:00" in the clinic timezone. */
export function formatSlotLabel(startsAtUtc: Date | string, tz: string): string {
    const d = typeof startsAtUtc === 'string' ? DateTime.fromISO(startsAtUtc) : DateTime.fromJSDate(startsAtUtc);
    return d.setZone(tz).toFormat("cccc d LLLL, HH:mm");
}

function sameInstant(a: string, b: string): boolean {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    return !isNaN(ta) && ta === tb;
}

function pendingMatches(stored: PendingAction | null, proposed: PendingAction): boolean {
    if (!stored || stored.type !== proposed.type) return false;
    if (stored.type === 'book' && proposed.type === 'book') {
        return (
            stored.serviceId === proposed.serviceId &&
            stored.practitionerId === proposed.practitionerId &&
            sameInstant(stored.startsAtUtc, proposed.startsAtUtc)
        );
    }
    if (stored.type === 'reschedule' && proposed.type === 'reschedule') {
        return (
            stored.appointmentId === proposed.appointmentId &&
            sameInstant(stored.newStartsAtUtc, proposed.newStartsAtUtc)
        );
    }
    if (stored.type === 'cancel' && proposed.type === 'cancel') {
        return stored.appointmentId === proposed.appointmentId;
    }
    return false;
}

function describeToolResult(name: string, result: any): string | null {
    if (name === 'book_appointment' && result?.appointmentId) {
        return `You're booked.${
            result?.label ? ` ${result.label}.` : ''
        } A member of staff may follow up to confirm details.`;
    }
    if (name === 'reschedule_appointment' && result?.appointmentId) {
        return `Rescheduled.${result?.label ? ` New time: ${result.label}.` : ''}`;
    }
    if (name === 'cancel_appointment' && result?.appointmentId) {
        return 'Your appointment has been cancelled.';
    }
    return null;
}

@Injectable()
export class AgentService {
    private readonly logger = new Logger(AgentService.name);
    private readonly apiKey: string | undefined;
    private readonly model: string;
    private client: Groq | null = null;

    constructor(
        config: ConfigService,
        private readonly booking: BookingService,
        private readonly conversations: ConversationsService,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
        @InjectRepository(Conversation) private readonly convoRepo: Repository<Conversation>,
    ) {
        this.apiKey = config.get<string>('GROQ_API_KEY');
        this.model = config.get<string>('GROQ_MODEL') ?? 'openai/gpt-oss-20b';
    }

    private getClient(): Groq {
        if (!this.client) {
            if (!this.apiKey) throw new Error('GROQ_API_KEY is not configured');
            // maxRetries: 0 — the SDK defaults to retrying 429/5xx with
            // exponential backoff, which inside a 6-iteration tool loop can
            // push a single message well past Vercel's 30s hard cap. We
            // surface rate-limit errors instead and let the loop break.
            // timeout: 10s per call — a single stall should never consume
            // the entire request budget.
            this.client = new Groq({
                apiKey: this.apiKey,
                maxRetries: 0,
                timeout: MODEL_CALL_TIMEOUT_MS,
            });
        }
        return this.client;
    }

    async handleMessage(
        ctx: AgentContext,
        conversation: Conversation,
        userMessage: string,
    ): Promise<AgentReply> {
        await this.conversations.appendMessage(conversation, 'patient', userMessage);

        // getHistoryForLLM already includes the user message we just saved,
        // so we do not re-append it here (doing so showed the model the
        // same message twice in a row).
        const history = await this.conversations.getHistoryForLLM(conversation, 20);
        const messages: ChatMessage[] = [
            { role: 'system', content: buildSystemPrompt(ctx) },
            ...history,
        ];

        const auditLog: AgentReply['toolCalls'] = [];
        const start = Date.now();
        const budgetExceeded = () => Date.now() - start > TOTAL_BUDGET_MS;

        for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
            if (budgetExceeded()) {
                this.logger.warn(`Agent total budget exceeded after ${Date.now() - start}ms`);
                return this.finishWithFallback(conversation, auditLog);
            }

            let completion;
            const callStart = Date.now();
            try {
                completion = await this.getClient().chat.completions.create({
                    model: this.model,
                    messages: messages as any,
                    tools: tools as any,
                    tool_choice: 'auto',
                    temperature: 0.3,
                });
                this.logger.log(`groq.chat ok iter=${i} dur=${Date.now() - callStart}ms`);
            } catch (err: any) {
                const status = err?.status ?? err?.response?.status;
                const code = err?.error?.error?.code ?? err?.error?.code;
                this.logger.warn(
                    `groq.chat err iter=${i} status=${status} code=${code} dur=${Date.now() - callStart}ms`,
                );
                if (status === 400 && (code === 'tool_use_failed' || /tool/.test(err?.message ?? ''))) {
                    messages.push({
                        role: 'system',
                        content:
                            'Your previous turn produced an invalid tool call. Try again: either reply in plain text, or produce a well-formed tool call that matches the schema exactly.',
                    });
                    continue;
                }
                // Timeout, 429 (retries disabled), 5xx, abort — fall back to a
                // code-written confirmation if a side-effect succeeded.
                return this.finishWithFallback(conversation, auditLog);
            }

            const choice = completion.choices[0].message;

            if (choice.tool_calls && choice.tool_calls.length > 0) {
                messages.push({
                    role: 'assistant',
                    content: choice.content ?? null,
                    tool_calls: choice.tool_calls as any,
                });

                for (const call of choice.tool_calls) {
                    const name = call.function.name;
                    let args: any = {};
                    try {
                        args = JSON.parse(call.function.arguments || '{}');
                    } catch {
                        // fall through
                    }

                    const toolStart = Date.now();
                    const { ok, result } = await this.runTool(ctx, conversation, name, args);
                    this.logger.log(`tool.${name} ok=${ok} dur=${Date.now() - toolStart}ms`);
                    auditLog.push({ name, args, result, succeeded: ok });
                    await this.conversations.appendAction(conversation, name, args, result, ok);

                    messages.push({
                        role: 'tool',
                        tool_call_id: call.id,
                        name,
                        content: JSON.stringify(result),
                    });
                }
                continue;
            }

            const reply = (choice.content ?? '').trim();
            await this.conversations.appendMessage(conversation, 'agent', reply);
            return { reply, toolCalls: auditLog };
        }

        this.logger.warn('Agent hit MAX_TOOL_ITERATIONS');
        return this.finishWithFallback(conversation, auditLog);
    }

    /**
     * Called when the model-call loop cannot complete — either because of a
     * provider timeout/rate-limit, the total budget ran out, or we exhausted
     * MAX_TOOL_ITERATIONS. If a booking / reschedule / cancel actually
     * succeeded during this turn, we write the confirmation ourselves from
     * the tool result rather than silently stranding the patient.
     */
    private async finishWithFallback(
        conversation: Conversation,
        auditLog: AgentReply['toolCalls'],
    ): Promise<AgentReply> {
        // A side effect only counts if the appointment row actually moved —
        // not if the tool merely stored a pending proposal.
        const lastSideEffect = [...auditLog].reverse().find(
            (c) =>
                c.succeeded &&
                c.result?.status !== 'awaiting_confirmation' &&
                c.result?.appointmentId &&
                (c.name === 'book_appointment' ||
                    c.name === 'reschedule_appointment' ||
                    c.name === 'cancel_appointment' ||
                    c.name === 'confirm_pending_action'),
        );
        const lastProposal = [...auditLog].reverse().find(
            (c) => c.succeeded && c.result?.status === 'awaiting_confirmation',
        );
        let reply: string;
        if (lastSideEffect) {
            reply =
                describeToolResult(lastSideEffect.name, lastSideEffect.result) ??
                "I've got that done for you.";
        } else if (lastProposal) {
            const label = lastProposal.result?.label ?? 'that';
            const verb =
                lastProposal.name === 'cancel_appointment'
                    ? 'cancel'
                    : lastProposal.name === 'reschedule_appointment'
                      ? 'reschedule to'
                      : 'book';
            reply = `Just to confirm — shall I ${verb} ${label}?`;
        } else {
            reply = "I'm having trouble completing that right now. Please try again in a moment.";
        }
        await this.conversations.appendMessage(conversation, 'agent', reply);
        return { reply, toolCalls: auditLog };
    }

    private async runTool(
        ctx: AgentContext,
        conversation: Conversation,
        name: string,
        args: any,
    ): Promise<{ ok: boolean; result: any }> {
        try {
            switch (name) {
                case 'check_availability': {
                    const serviceId = requireUuid('serviceId', args.serviceId);
                    const practitionerId = args.practitionerId
                        ? requireUuid('practitionerId', args.practitionerId)
                        : undefined;
                    const fromUtc = requireIsoDate('fromUtc', args.fromUtc);
                    const toUtc = requireIsoDate('toUtc', args.toUtc);
                    const allSlots = await this.booking.getAvailableSlots({
                        clinicId: ctx.clinicId,
                        practitionerId,
                        serviceId,
                        fromUtc,
                        toUtc,
                    });
                    // Hand the model a short, pre-labeled list so it never has
                    // to compute a weekday itself. Say explicitly when more
                    // exist so it can offer to look further.
                    const limit = 3;
                    const shown = allSlots.slice(0, limit).map((s) => ({
                        startsAt: s.startsAt,
                        endsAt: s.endsAt,
                        practitionerId: s.practitionerId,
                        practitionerName: s.practitionerName,
                        label: formatSlotLabel(s.startsAt, ctx.clinicTimezone),
                    }));
                    return {
                        ok: true,
                        result: { slots: shown, moreAvailable: allSlots.length > shown.length },
                    };
                }
                case 'book_appointment': {
                    const serviceId = requireUuid('serviceId', args.serviceId);
                    const practitionerId = requireUuid('practitionerId', args.practitionerId);
                    const startsAtUtc = requireIsoDate('startsAtUtc', args.startsAtUtc);
                    const proposed: PendingAction = {
                        type: 'book',
                        serviceId,
                        practitionerId,
                        startsAtUtc: startsAtUtc.toISOString(),
                        label: formatSlotLabel(startsAtUtc, ctx.clinicTimezone),
                    };
                    if (!pendingMatches(conversation.pendingAction, proposed)) {
                        await this.setPending(conversation, proposed);
                        return {
                            ok: true,
                            result: {
                                status: 'awaiting_confirmation',
                                label: proposed.label,
                                note: 'Do NOT call this tool again until the patient confirms this exact action.',
                            },
                        };
                    }
                    // Idempotent: if this patient already has a booked
                    // appointment with this practitioner at this start, return
                    // it instead of creating a duplicate (handles retries).
                    const existing = await this.appointments.findOne({
                        where: {
                            clinic: { id: ctx.clinicId },
                            patient: { id: ctx.patientId },
                            practitioner: { id: practitionerId },
                            startsAt: startsAtUtc,
                            status: 'booked',
                        },
                    });
                    const appt = existing
                        ? existing
                        : await this.booking.book({
                              clinicId: ctx.clinicId,
                              practitionerId,
                              patientId: ctx.patientId,
                              serviceId,
                              startsAtUtc,
                          });
                    await this.clearPending(conversation);
                    return {
                        ok: true,
                        result: {
                            appointmentId: appt.id,
                            startsAt: appt.startsAt,
                            endsAt: appt.endsAt,
                            label: formatSlotLabel(appt.startsAt, ctx.clinicTimezone),
                            idempotent: Boolean(existing),
                        },
                    };
                }
                case 'reschedule_appointment': {
                    const appointmentId = requireUuid('appointmentId', args.appointmentId);
                    const newStartsAt = requireIsoDate('newStartsAtUtc', args.newStartsAtUtc);
                    await this.assertAppointmentForPatient(appointmentId, ctx);
                    const proposed: PendingAction = {
                        type: 'reschedule',
                        appointmentId,
                        newStartsAtUtc: newStartsAt.toISOString(),
                        label: formatSlotLabel(newStartsAt, ctx.clinicTimezone),
                    };
                    if (!pendingMatches(conversation.pendingAction, proposed)) {
                        await this.setPending(conversation, proposed);
                        return {
                            ok: true,
                            result: {
                                status: 'awaiting_confirmation',
                                label: proposed.label,
                                note: 'Do NOT call this tool again until the patient confirms this exact action.',
                            },
                        };
                    }
                    const appt = await this.booking.reschedule(appointmentId, newStartsAt);
                    await this.clearPending(conversation);
                    return {
                        ok: true,
                        result: {
                            appointmentId: appt.id,
                            startsAt: appt.startsAt,
                            label: formatSlotLabel(appt.startsAt, ctx.clinicTimezone),
                        },
                    };
                }
                case 'cancel_appointment': {
                    const appointmentId = requireUuid('appointmentId', args.appointmentId);
                    await this.assertAppointmentForPatient(appointmentId, ctx);
                    const existing = await this.appointments.findOne({
                        where: { id: appointmentId },
                    });
                    const proposed: PendingAction = {
                        type: 'cancel',
                        appointmentId,
                        label: existing ? formatSlotLabel(existing.startsAt, ctx.clinicTimezone) : '',
                    };
                    if (!pendingMatches(conversation.pendingAction, proposed)) {
                        await this.setPending(conversation, proposed);
                        return {
                            ok: true,
                            result: {
                                status: 'awaiting_confirmation',
                                label: proposed.label,
                                note: 'Do NOT call this tool again until the patient confirms this exact action.',
                            },
                        };
                    }
                    const appt = await this.booking.cancel(appointmentId);
                    await this.clearPending(conversation);
                    return { ok: true, result: { appointmentId: appt.id, status: appt.status } };
                }
                default:
                    return { ok: false, result: { error: `Unknown tool: ${name}` } };
            }
        } catch (err: any) {
            return {
                ok: false,
                result: { error: err?.response?.message ?? err?.message ?? 'Tool failed' },
            };
        }
    }

    private async setPending(conversation: Conversation, action: PendingAction) {
        conversation.pendingAction = action;
        await this.convoRepo.update({ id: conversation.id }, { pendingAction: action });
    }

    private async clearPending(conversation: Conversation) {
        conversation.pendingAction = null;
        await this.convoRepo.update({ id: conversation.id }, { pendingAction: null });
    }

    private async assertAppointmentForPatient(id: string, ctx: AgentContext) {
        const row = await this.appointments.findOne({
            where: { id },
            relations: { clinic: true, patient: true },
        });
        if (!row || row.clinic.id !== ctx.clinicId || row.patient.id !== ctx.patientId) {
            throw new Error('Appointment not found for this patient');
        }
    }
}
