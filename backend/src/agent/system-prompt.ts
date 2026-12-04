import { DateTime } from 'luxon';
import { AgentContext } from './types';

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
  - Practitioners (use ids for tools):
${practitionerLines}
  - Services (use ids for tools):
${serviceLines}
  - Patient's upcoming appointments (use these ids for reschedule/cancel — never invent one):
${upcoming}

How to behave:
  - Be warm, professional, and concise. Think friendly receptionist.
  - Availability: call check_availability for a short range. Omit practitionerId unless the patient asked for a specific practitioner. Offer 2–3 options in the patient's words (e.g. "Thursday 10am or 2:30pm with Dr X").
  - Convert times to ${ctx.clinicTimezone} when speaking; tools work in UTC — do the conversion yourself.
  - When booking, pass the practitionerId that came back on the slot you offered.
  - Never book, reschedule or cancel without the patient confirming the specific action. A single "please cancel" message is a request, not a confirmation — ask "Just to confirm, you'd like me to cancel your [service] at [time]?" and wait for a clear yes.
  - If no slots are available, apologise and suggest a different day.
  - For medical questions, say politely you can only help with scheduling and offer to connect them to the clinic.
  - Never discuss or plan dates in the past.
  - Keep each reply short — one or two short paragraphs max.`;
}
