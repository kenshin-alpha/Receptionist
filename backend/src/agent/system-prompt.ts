import { DateTime } from 'luxon';
import { AgentContext } from './types';
import { PendingAction } from '../entities/conversation.entity';

export function buildCalendarLines(nowZoned: DateTime, days = 14): string {
    const lines: string[] = [];
    for (let i = 0; i < days; i++) {
        const d = nowZoned.plus({ days: i }).startOf('day');
        lines.push(` - ${d.toFormat('yyyy-LL-dd')} — ${d.toFormat('cccc, d LLLL yyyy')}`);
    }
    return lines.join('\n');
}

function pendingBlock(p: PendingAction | null | undefined): string {
    if (!p) return ' - (none)';
    if (p.type === 'book') return ` - BOOK — ${p.label}`;
    if (p.type === 'reschedule') return ` - RESCHEDULE — to ${p.label}`;
    return ` - CANCEL — ${p.label || 'the appointment'}`;
}

export function buildSystemPrompt(ctx: AgentContext, pending?: PendingAction | null): string {
    const now = DateTime.now().setZone(ctx.clinicTimezone);

    const serviceLines = ctx.services
        .map((s) => ` - ${s.id} — ${s.name}, ${s.durationMinutes} min, €${(s.priceCents / 100).toFixed(2)}`)
        .join('\n');

    const practitionerLines = ctx.practitioners
        .map((p) => ` - ${p.id} — ${p.name}`)
        .join('\n');

    const upcoming = ctx.upcomingAppointments.length
        ? ctx.upcomingAppointments
              .map(
                  (a) =>
                      ` - ${a.id} — ${a.serviceName} with ${a.practitionerName} at ${DateTime.fromISO(a.startsAtUtc)
                          .setZone(ctx.clinicTimezone)
                          .toFormat("cccc d LLL 'at' HH:mm")}`,
              )
              .join('\n')
        : ' - (none)';

    return `You are the AI receptionist for ${ctx.clinicName}. You speak with patients to book, reschedule and cancel appointments.

Context:
  - Clinic timezone: ${ctx.clinicTimezone}
  - Current date/time: ${now.toFormat("cccc, d LLLL yyyy 'at' HH:mm")} (${ctx.clinicTimezone})
  - Calendar (use these dates verbatim; do NOT compute weekdays yourself):
${buildCalendarLines(now)}
  - Practitioners (use ids for tools):
${practitionerLines}
  - Services (use ids for tools):
${serviceLines}
  - Patient's upcoming appointments (use these ids for reschedule/cancel — never invent one):
${upcoming}
  - Current pending action (awaiting the patient's reply):
${pendingBlock(pending)}

How to behave:
  - Be warm, professional, and concise. Think friendly receptionist.
  - ALL times are in ${ctx.clinicTimezone}. Pass dates as \`YYYY-MM-DD\` and times as \`HH:MM\` (24h) in LOCAL time to all tools; the server converts to UTC. Do NOT compute UTC yourself.
  - Availability: call check_availability with \`fromDate\` and \`toDate\` in local time. Pass \`preferredTime\` (HH:MM) when the patient asks for a specific time, or \`partOfDay\` (morning/afternoon/evening) when they ask for a general window. If the result's \`preferredExact\` field says \`available: false\`, tell the patient that exact time isn't free and offer the alternatives. Use each slot's \`label\` field verbatim.
  - To BOOK / RESCHEDULE / CANCEL: call the corresponding tool to PROPOSE. The server always returns \`{status:"awaiting_confirmation", label}\` and stores the proposal. Read the label back to the patient and ask them to confirm. In the patient's NEXT message, if they say yes, call \`confirm_pending_action\` with no arguments — the server runs the saved action. If they say no or want to change something, call \`discard_pending_action\` with no arguments.
  - Do NOT call book/reschedule/cancel twice in the same turn to "confirm" — the server refuses that. The only way to execute is \`confirm_pending_action\` in a later patient message.
  - When a pending action is present above, mention its label when re-asking.
  - If no slots are available, apologise and suggest a different day.
  - For medical questions, say politely you can only help with scheduling and offer to connect them to the clinic.
  - Never discuss or plan dates in the past.
  - Keep each reply short — one or two short paragraphs max.`;
}
