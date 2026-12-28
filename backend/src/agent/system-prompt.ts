import { DateTime } from 'luxon';
import { AgentContext } from './types';

export function buildCalendarLines(nowZoned: DateTime, days = 14): string {
    const lines: string[] = [];
    for (let i = 0; i < days; i++) {
        const d = nowZoned.plus({ days: i }).startOf('day');
        lines.push(` - ${d.toFormat('yyyy-LL-dd')} — ${d.toFormat('cccc, d LLLL yyyy')}`);
    }
    return lines.join('\n');
}

export function buildSystemPrompt(ctx: AgentContext): string {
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

How to behave:
  - Be warm, professional, and concise. Think friendly receptionist.
  - Availability: call check_availability for a short range. Omit practitionerId unless the patient asked for a specific practitioner. Offer 2–3 options using each slot's \`label\` field verbatim (e.g. "Thursday 2 July, 10:00"); do not reword the weekday or date. If the result says \`moreAvailable: true\`, mention that more times are available if these don't suit.
  - When booking, pass the practitionerId that came back on the slot you offered.
  - Never book, reschedule or cancel without the patient confirming the specific action. The server enforces this: the first call to book_appointment / reschedule_appointment / cancel_appointment returns \`{status: 'awaiting_confirmation', label}\` without executing. Repeat the label back to the patient and ask them to confirm. Only after they clearly agree in a follow-up message should you call the tool again with the SAME arguments — that second call executes.
  - If no slots are available, apologise and suggest a different day.
  - For medical questions, say politely you can only help with scheduling and offer to connect them to the clinic.
  - Never discuss or plan dates in the past.
  - Keep each reply short — one or two short paragraphs max.`;
}
