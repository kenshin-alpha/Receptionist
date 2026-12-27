import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Groq from 'groq-sdk';
import { BookingService } from '../booking/booking.service';
import { tools } from './tools';
import { buildSystemPrompt } from './system-prompt';
import { AgentContext, AgentReply, ChatMessage } from './types';
import { Appointment } from '../entities/appointment.entity';
import { Conversation } from '../entities/conversation.entity';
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
    ) {
        this.apiKey = config.get<string>('GROQ_API_KEY');
        this.model = config.get<string>('GROQ_MODEL') ?? 'openai/gpt-oss-20b';
    }

    private getClient(): Groq {
        if (!this.client) {
            if (!this.apiKey) throw new Error('GROQ_API_KEY is not configured');
            this.client = new Groq({ apiKey: this.apiKey });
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

        for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
            let completion;
            try {
                completion = await this.getClient().chat.completions.create({
                    model: this.model,
                    messages: messages as any,
                    tools: tools as any,
                    tool_choice: 'auto',
                    temperature: 0.3,
                });
            } catch (err: any) {
                const status = err?.status ?? err?.response?.status;
                const code = err?.error?.error?.code ?? err?.error?.code;
                if (status === 400 && (code === 'tool_use_failed' || /tool/.test(err?.message ?? ''))) {
                    this.logger.warn(`Groq tool_use_failed, reprompting: ${err?.message}`);
                    messages.push({
                        role: 'system',
                        content:
                            'Your previous turn produced an invalid tool call. Try again: either reply in plain text, or produce a well-formed tool call that matches the schema exactly.',
                    });
                    continue;
                }
                throw err;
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

                    const { ok, result } = await this.runTool(ctx, name, args);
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
        const fallback = "I'm having trouble completing that right now. Let me put you through to a human — one moment.";
        await this.conversations.appendMessage(conversation, 'agent', fallback);
        return { reply: fallback, toolCalls: auditLog };
    }

    private async runTool(
        ctx: AgentContext,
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
                    const slots = await this.booking.getAvailableSlots({
                        clinicId: ctx.clinicId,
                        practitionerId,
                        serviceId,
                        fromUtc,
                        toUtc,
                    });
                    return { ok: true, result: { slots: slots.slice(0, 20) } };
                }
                case 'book_appointment': {
                    const serviceId = requireUuid('serviceId', args.serviceId);
                    const practitionerId = requireUuid('practitionerId', args.practitionerId);
                    const startsAtUtc = requireIsoDate('startsAtUtc', args.startsAtUtc);
                    const appt = await this.booking.book({
                        clinicId: ctx.clinicId,
                        practitionerId,
                        patientId: ctx.patientId,
                        serviceId,
                        startsAtUtc,
                    });
                    return {
                        ok: true,
                        result: { appointmentId: appt.id, startsAt: appt.startsAt, endsAt: appt.endsAt },
                    };
                }
                case 'reschedule_appointment': {
                    const appointmentId = requireUuid('appointmentId', args.appointmentId);
                    const newStartsAt = requireIsoDate('newStartsAtUtc', args.newStartsAtUtc);
                    await this.assertAppointmentForPatient(appointmentId, ctx);
                    const appt = await this.booking.reschedule(appointmentId, newStartsAt);
                    return { ok: true, result: { appointmentId: appt.id, startsAt: appt.startsAt } };
                }
                case 'cancel_appointment': {
                    const appointmentId = requireUuid('appointmentId', args.appointmentId);
                    await this.assertAppointmentForPatient(appointmentId, ctx);
                    const appt = await this.booking.cancel(appointmentId);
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
