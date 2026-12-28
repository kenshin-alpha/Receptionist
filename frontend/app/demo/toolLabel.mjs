/**
 * Pure label logic for tool-call pills in the demo chat.
 *
 * Returns a string to render, or null to hide the pill entirely.
 * The input `call` is the audit-log entry the backend returns for one
 * tool invocation: `{ name, args, result, succeeded }`.
 *
 * Why this is its own module: book/reschedule/cancel now only PROPOSE
 * (status: "awaiting_confirmation"); the actual execution lives in
 * confirm_pending_action and carries `result.kind`. The label has to
 * follow the result, not the tool name.
 */
export function toolLabel(call) {
    if (!call || typeof call.name !== 'string') return null;
    const name = call.name;
    const result = call.result || {};

    if (name === 'check_availability') return 'Checked availability';

    if (name === 'book_appointment' || name === 'reschedule_appointment' || name === 'cancel_appointment') {
        if (result.status === 'awaiting_confirmation') return 'Asked to confirm';
        // If any older code path still executes directly, fall back to a neutral label.
        return 'Updated the appointment';
    }

    if (name === 'confirm_pending_action') {
        const kind = result.kind;
        if (kind === 'book') return 'Booked';
        if (kind === 'reschedule') return 'Rescheduled';
        if (kind === 'cancel') return 'Cancelled';
        return 'Confirmed';
    }

    if (name === 'discard_pending_action') return 'Discarded';

    return null;
}
