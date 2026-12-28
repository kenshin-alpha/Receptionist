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
export const PENDING_ACTION_TTL_MS = 15 * 60 * 1000;
/** Smallest remaining-time window that is worth starting a model call in. */
const MIN_MODEL_CALL_MS = 2_000;

/** "Tuesday 29 December, 09:00" in the clinic timezone. */
export function formatSlotLabel(startsAtUtc: Date | string, tz: string): string {
    const d = typeof startsAtUtc === 'string' ? DateTime.fromISO(startsAtUtc) : DateTime.fromJSDate(startsAtUtc);
    return d.setZone(tz).toFormat("cccc d LLLL, HH:mm");
}

/**
 * Convert a clinic-local wall-clock date + time (YYYY-MM-DD + HH:MM) to the
 * matching UTC instant, honouring DST on the given day. Throws on invalid.
 */
export function localDateTimeToUtc(date: string, time: string, zone: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD');
    if (!/^\d{1,2}:\d{2}$/.test(time)) throw new Error('time must be HH:MM');
    const [h, m] = time.split(':').map((x) => parseInt(x, 10));
    const dt = DateTime.fromISO(`${date}T00:00`, { zone }).set({ hour: h, minute: m });
    if (!dt.isValid) throw new Error(`invalid local datetime: ${dt.invalidExplanation ?? ''}`);
    return dt.toUTC().toJSDate();
}

/**
 * Something real happened this turn — either an execution landed (a
 * confirm_pending_action that produced an appointmentId) or at least one
 * proposal is now awaiting confirmation. Used to decide whether a 429 can
 * safely be reported as "busy" (it can't, when the patient has already been
 * booked or we owe them a confirmation question).
 */
export function hasSideEffectOrProposal(auditLog: { name: string; result: any; succeeded: boolean }[]): boolean {
    for (const c of auditLog) {
        if (!c.succeeded) continue;
        if (c.name === 'confirm_pending_action' && c.result?.appointmentId) return true;
        if (c.result?.status === 'awaiting_confirmation') return true;
    }
    return false;
}

export function describePendingAction(a: PendingAction): string {
    if (a.type === 'book') return `BOOK — ${a.label}`;
    if (a.type === 'reschedule') return `RESCHEDULE — to ${a.label}`;
    return `CANCEL — ${a.label || 'the appointment'}`;
}

/**
 * Code-written question for a proposal that just stored a pending action.
 * Called straight after the tool result, bypassing the model — so the model
 * can never tell the patient something is already done when it isn't.
 */
export function writeProposalQuestion(toolName: string, result: any): string {
    const label: string = result?.label || 'that';
    if (toolName === 'cancel_appointment') return `Just to confirm, shall I cancel ${label}?`;
    if (toolName === 'reschedule_appointment') return `Just to confirm, shall I reschedule to ${label}?`;
    return `Just to confirm, shall I book ${label}?`;
}

function describeToolResult(name: string, result: any): string | null {
    const label = result?.label;
    if (name === 'confirm_pending_action' && result?.appointmentId) {
        const kind = result?.kind;
        if (kind === 'book') return `You're booked.${label ? ` ${label}.` : ''} A member of staff may follow up to confirm details.`;
        if (kind === 'reschedule') return `Rescheduled.${label ? ` New time: ${label}.` : ''}`;
        if (kind === 'cancel') return 'Your appointment has been cancelled.';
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
        const saved = await this.conversations.appendMessage(conversation, 'patient', userMessage);
        const currentMessageId = saved.id;

        const history = await this.conversations.getHistoryForLLM(conversation, 20);
        const messages: ChatMessage[] = [
            { role: 'system', content: buildSystemPrompt(ctx, conversation.pendingAction) },
            ...history,
        ];

        const auditLog: AgentReply['toolCalls'] = [];
        const start = Date.now();
        const remaining = () => TOTAL_BUDGET_MS - (Date.now() - start);

        for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
            const left = remaining();
            if (left < MIN_MODEL_CALL_MS) {
                this.logger.warn(`Agent budget too low to start iter=${i} (remaining=${left}ms)`);
                return this.finishWithFallback(conversation, auditLog);
            }

            let completion;
            const callStart = Date.now();
            const perCallTimeout = Math.min(MODEL_CALL_TIMEOUT_MS, left);
            try {
                completion = await this.getClient().chat.completions.create(
                    {
                        model: this.model,
                        messages: messages as any,
                        tools: tools as any,
                        tool_choice: 'auto',
                        temperature: 0.3,
                    },
                    { timeout: perCallTimeout },
                );
                this.logger.log(
                    `groq.chat ok iter=${i} dur=${Date.now() - callStart}ms budget_left=${remaining()}ms`,
                );
            } catch (err: any) {
                const status = err?.status ?? err?.response?.status;
                const code = err?.error?.error?.code ?? err?.error?.code;
                this.logger.warn(
                    `groq.chat err iter=${i} status=${status} code=${code} dur=${Date.now() - callStart}ms budget_left=${remaining()}ms`,
                );
                if (status === 400 && (code === 'tool_use_failed' || /tool/.test(err?.message ?? ''))) {
                    messages.push({
                        role: 'system',
                        content:
                            'Your previous turn produced an invalid tool call. Try again: either reply in plain text, or produce a well-formed tool call that matches the schema exactly.',
                    });
                    continue;
                }
                if (status === 429) {
                    // If something real already happened this turn (an
                    // execution or a proposal), tell the patient about THAT —
                    // do not swallow a successful booking behind a "busy"
                    // notice. Only when neither happened is the busy message
                    // the honest reply, and only then do we refund the demo
                    // counter.
                    if (hasSideEffectOrProposal(auditLog)) {
                        return this.finishWithFallback(conversation, auditLog);
                    }
                    return this.finishWithBusyMessage(conversation, auditLog);
                }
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
                    if (remaining() < 500) {
                        this.logger.warn(`Agent budget exhausted before tool.${call.function.name}`);
                        return this.finishWithFallback(conversation, auditLog);
                    }
                    const name = call.function.name;
                    let args: any = {};
                    try {
                        args = JSON.parse(call.function.arguments || '{}');
                    } catch {
                        // fall through
                    }

                    const toolStart = Date.now();
                    const { ok, result } = await this.runTool(ctx, conversation, currentMessageId, name, args);
                    this.logger.log(
                        `tool.${name} ok=${ok} dur=${Date.now() - toolStart}ms budget_left=${remaining()}ms`,
                    );
                    auditLog.push({ name, args, result, succeeded: ok });
                    await this.conversations.appendAction(conversation, name, args, result, ok);

                    messages.push({
                        role: 'tool',
                        tool_call_id: call.id,
                        name,
                        content: JSON.stringify(result),
                    });

                    // End the turn in code the moment a side-effecting tool
                    // reports a decisive outcome — a stored proposal or an
                    // executed action. Letting the model narrate those has
                    // caused wrong past-tense replies ("your appointment has
                    // been cancelled" for a proposal) and wastes a Groq call.
                    if (ok) {
                        const r = result as any;
                        if (r?.status === 'awaiting_confirmation') {
                            const reply = writeProposalQuestion(name, r);
                            await this.conversations.appendMessage(conversation, 'agent', reply);
                            return { reply, toolCalls: auditLog };
                        }
                        if (name === 'confirm_pending_action' && r?.appointmentId) {
                            const reply =
                                describeToolResult(name, r) ?? "I've got that done for you.";
                            await this.conversations.appendMessage(conversation, 'agent', reply);
                            return { reply, toolCalls: auditLog };
                        }
                    }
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
    /**
     * Groq returned 429 (rate limit). Tell the patient the demo is busy and
     * flag the reply so the caller (demo controller) can refund the user's
     * message counter — a failure that isn't their fault shouldn't eat one
     * of the 20 demo messages.
     */
    private async finishWithBusyMessage(
        conversation: Conversation,
        auditLog: AgentReply['toolCalls'],
    ): Promise<AgentReply> {
        const reply = 'The demo is busy. Please try again in about a minute.';
        await this.conversations.appendMessage(conversation, 'agent', reply);
        return { reply, toolCalls: auditLog, rateLimited: true };
    }

    private async finishWithFallback(
        conversation: Conversation,
        auditLog: AgentReply['toolCalls'],
    ): Promise<AgentReply> {
        // A side effect only counts if the appointment row actually moved —
        // not if the tool merely stored a pending proposal.
        const lastSideEffect = [...auditLog].reverse().find(
            (c) =>
                c.succeeded &&
                (c.result as any)?.status !== 'awaiting_confirmation' &&
                (c.result as any)?.appointmentId &&
                c.name === 'confirm_pending_action',
        );
        const lastProposal = [...auditLog].reverse().find(
            (c) => c.succeeded && (c.result as any)?.status === 'awaiting_confirmation',
        );
        let reply: string;
        if (lastSideEffect) {
            reply =
                describeToolResult(lastSideEffect.name, lastSideEffect.result) ??
                "I've got that done for you.";
        } else if (lastProposal) {
            const label = (lastProposal.result as any)?.label ?? 'that';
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
        currentMessageId: string,
        name: string,
        args: any,
    ): Promise<{ ok: boolean; result: any }> {
        try {
            switch (name) {
                case 'check_availability':
                    return await this.checkAvailabilityTool(ctx, args);
                case 'book_appointment':
                    return await this.proposeBookTool(ctx, conversation, currentMessageId, args);
                case 'reschedule_appointment':
                    return await this.proposeRescheduleTool(ctx, conversation, currentMessageId, args);
                case 'cancel_appointment':
                    return await this.proposeCancelTool(ctx, conversation, currentMessageId, args);
                case 'confirm_pending_action':
                    return await this.confirmPendingActionTool(ctx, conversation, currentMessageId);
                case 'discard_pending_action':
                    return await this.discardPendingActionTool(conversation);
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

    private async checkAvailabilityTool(ctx: AgentContext, args: any): Promise<{ ok: boolean; result: any }> {
        const serviceId = requireUuid('serviceId', args.serviceId);
        const practitionerId = args.practitionerId
            ? requireUuid('practitionerId', args.practitionerId)
            : undefined;
        const fromDate: string = args.fromDate;
        const toDate: string = args.toDate;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) throw new Error('fromDate must be YYYY-MM-DD');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(toDate)) throw new Error('toDate must be YYYY-MM-DD');
        const tz = ctx.clinicTimezone;
        const fromUtc = DateTime.fromISO(`${fromDate}T00:00`, { zone: tz }).toUTC().toJSDate();
        const toUtc = DateTime.fromISO(`${toDate}T00:00`, { zone: tz })
            .plus({ days: 1 })
            .toUTC()
            .toJSDate();
        const preferredTime: string | undefined = args.preferredTime;
        const partOfDay: 'morning' | 'afternoon' | 'evening' | undefined = args.partOfDay;

        const allSlots = await this.booking.getAvailableSlots({
            clinicId: ctx.clinicId,
            practitionerId,
            serviceId,
            fromUtc,
            toUtc,
        });

        const inPartOfDay = (iso: string | Date) => {
            if (!partOfDay) return true;
            const h = DateTime.fromJSDate(new Date(iso as any)).setZone(tz).hour;
            if (partOfDay === 'morning') return h < 12;
            if (partOfDay === 'afternoon') return h >= 12 && h < 17;
            return h >= 17;
        };
        const filtered = allSlots.filter((s) => inPartOfDay(s.startsAt));

        // Merge identical instants across practitioners — avoid showing the
        // "same time twice" the review called out. Keep the first entry.
        const byInstant = new Map<string, any>();
        for (const s of filtered) {
            const key = new Date(s.startsAt as any).toISOString();
            if (!byInstant.has(key)) byInstant.set(key, s);
        }
        let unique = [...byInstant.values()];

        // If the patient mentioned a time, rank by proximity; else spread out.
        let ranked = unique;
        if (preferredTime && /^\d{1,2}:\d{2}$/.test(preferredTime)) {
            const [ph, pm] = preferredTime.split(':').map((x) => parseInt(x, 10));
            const pref = ph * 60 + pm;
            ranked = [...unique].sort((a, b) => {
                const da = DateTime.fromJSDate(new Date(a.startsAt as any)).setZone(tz);
                const db = DateTime.fromJSDate(new Date(b.startsAt as any)).setZone(tz);
                return Math.abs(da.hour * 60 + da.minute - pref) - Math.abs(db.hour * 60 + db.minute - pref);
            });
        } else if (unique.length > 3) {
            // Spread: pick first, middle, last.
            ranked = [unique[0], unique[Math.floor(unique.length / 2)], unique[unique.length - 1]];
        }
        const shown = ranked.slice(0, 3).map((s) => ({
            startsAt: s.startsAt,
            endsAt: s.endsAt,
            practitionerId: s.practitionerId,
            practitionerName: s.practitionerName,
            label: formatSlotLabel(s.startsAt, tz),
        }));

        let preferredExact: { available: boolean; label?: string } | undefined;
        if (preferredTime) {
            const match = unique.find((s) => {
                const d = DateTime.fromJSDate(new Date(s.startsAt as any)).setZone(tz);
                return d.toFormat('HH:mm') === preferredTime.padStart(5, '0');
            });
            preferredExact = match
                ? { available: true, label: formatSlotLabel(match.startsAt, tz) }
                : { available: false };
        }

        return {
            ok: true,
            result: {
                slots: shown,
                moreAvailable: unique.length > shown.length,
                preferredExact,
            },
        };
    }

    private async proposeBookTool(
        ctx: AgentContext,
        conversation: Conversation,
        currentMessageId: string,
        args: any,
    ): Promise<{ ok: boolean; result: any }> {
        const serviceId = requireUuid('serviceId', args.serviceId);
        const practitionerId = requireUuid('practitionerId', args.practitionerId);
        const startsAtUtc = localDateTimeToUtc(args.date, args.time, ctx.clinicTimezone);
        const label = formatSlotLabel(startsAtUtc, ctx.clinicTimezone);
        const proposed: PendingAction = {
            type: 'book',
            serviceId,
            practitionerId,
            startsAtUtc: startsAtUtc.toISOString(),
            label,
            createdForMessageId: currentMessageId,
            createdAtIso: new Date().toISOString(),
        };
        await this.setPending(conversation, proposed);
        return {
            ok: true,
            result: {
                status: 'awaiting_confirmation',
                label,
                note: 'Stored. Ask the patient to confirm. On their NEXT message, call confirm_pending_action with no args.',
            },
        };
    }

    private async proposeRescheduleTool(
        ctx: AgentContext,
        conversation: Conversation,
        currentMessageId: string,
        args: any,
    ): Promise<{ ok: boolean; result: any }> {
        const appointmentId = requireUuid('appointmentId', args.appointmentId);
        const newStartsAt = localDateTimeToUtc(args.newDate, args.newTime, ctx.clinicTimezone);
        await this.assertAppointmentForPatient(appointmentId, ctx);
        const label = formatSlotLabel(newStartsAt, ctx.clinicTimezone);
        const proposed: PendingAction = {
            type: 'reschedule',
            appointmentId,
            newStartsAtUtc: newStartsAt.toISOString(),
            label,
            createdForMessageId: currentMessageId,
            createdAtIso: new Date().toISOString(),
        };
        await this.setPending(conversation, proposed);
        return {
            ok: true,
            result: {
                status: 'awaiting_confirmation',
                label,
                note: 'Stored. Ask the patient to confirm. On their NEXT message, call confirm_pending_action with no args.',
            },
        };
    }

    private async proposeCancelTool(
        ctx: AgentContext,
        conversation: Conversation,
        currentMessageId: string,
        args: any,
    ): Promise<{ ok: boolean; result: any }> {
        const appointmentId = requireUuid('appointmentId', args.appointmentId);
        await this.assertAppointmentForPatient(appointmentId, ctx);
        const existing = await this.appointments.findOne({ where: { id: appointmentId } });
        const label = existing ? formatSlotLabel(existing.startsAt, ctx.clinicTimezone) : '';
        const proposed: PendingAction = {
            type: 'cancel',
            appointmentId,
            label,
            createdForMessageId: currentMessageId,
            createdAtIso: new Date().toISOString(),
        };
        await this.setPending(conversation, proposed);
        return {
            ok: true,
            result: {
                status: 'awaiting_confirmation',
                label,
                note: 'Stored. Ask the patient to confirm. On their NEXT message, call confirm_pending_action with no args.',
            },
        };
    }

    private async confirmPendingActionTool(
        ctx: AgentContext,
        conversation: Conversation,
        currentMessageId: string,
    ): Promise<{ ok: boolean; result: any }> {
        const p = conversation.pendingAction;
        if (!p) return { ok: false, result: { error: 'No pending action to confirm.' } };
        if (p.createdForMessageId === currentMessageId) {
            return {
                ok: false,
                result: {
                    error:
                        'Confirmation refused: this pending action was created by the current patient message. Wait for the patient to reply, then try again.',
                },
            };
        }
        const ageMs = Date.now() - Date.parse(p.createdAtIso);
        if (isNaN(ageMs) || ageMs > PENDING_ACTION_TTL_MS) {
            await this.clearPending(conversation);
            return {
                ok: false,
                result: { error: 'Pending action expired (older than 15 minutes). Please propose it again.' },
            };
        }

        if (p.type === 'book') {
            const startsAtUtc = new Date(p.startsAtUtc);
            // Idempotency against patient-level duplicate on retry.
            const existing = await this.appointments.findOne({
                where: {
                    clinic: { id: ctx.clinicId },
                    patient: { id: ctx.patientId },
                    practitioner: { id: p.practitionerId },
                    startsAt: startsAtUtc,
                    status: 'booked',
                },
            });
            const appt = existing
                ? existing
                : await this.booking.book({
                      clinicId: ctx.clinicId,
                      patientId: ctx.patientId,
                      serviceId: p.serviceId,
                      practitionerId: p.practitionerId,
                      startsAtUtc,
                  });
            await this.clearPending(conversation);
            return {
                ok: true,
                result: {
                    kind: 'book',
                    appointmentId: appt.id,
                    startsAt: appt.startsAt,
                    endsAt: appt.endsAt,
                    label: formatSlotLabel(appt.startsAt, ctx.clinicTimezone),
                    idempotent: Boolean(existing),
                },
            };
        }
        if (p.type === 'reschedule') {
            const appt = await this.booking.reschedule(p.appointmentId, new Date(p.newStartsAtUtc));
            await this.clearPending(conversation);
            return {
                ok: true,
                result: {
                    kind: 'reschedule',
                    appointmentId: appt.id,
                    startsAt: appt.startsAt,
                    label: formatSlotLabel(appt.startsAt, ctx.clinicTimezone),
                },
            };
        }
        // cancel
        const appt = await this.booking.cancel(p.appointmentId);
        await this.clearPending(conversation);
        return { ok: true, result: { kind: 'cancel', appointmentId: appt.id, status: appt.status, label: p.label } };
    }

    private async discardPendingActionTool(
        conversation: Conversation,
    ): Promise<{ ok: boolean; result: any }> {
        const had = Boolean(conversation.pendingAction);
        await this.clearPending(conversation);
        return { ok: true, result: { cleared: had } };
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
