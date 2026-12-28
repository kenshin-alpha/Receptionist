// Shared JSON Schema definitions for the booking tools.
// Both the Groq tool-calling path (src/agent/tools.ts) and the MCP server
// (src/mcp/) consume these so the two paths never drift.

export const toolDescriptions = {
    check_availability:
        'Find free appointment slots for a service within a local date range. Pass the clinic-local dates; the server converts. Returns a small spread of slots with ready-made labels. Use preferredTime (HH:MM) or partOfDay to narrow.',
    book_appointment:
        'Propose a new appointment in the clinic\'s local time. ALWAYS returns {status:"awaiting_confirmation"} on the first call — the server stores the proposal and does NOT book. After the patient confirms in their next message, call confirm_pending_action (no args) to run the saved action. Do not call book_appointment twice in the same turn to "confirm" — that will not work.',
    reschedule_appointment:
        'Propose moving an existing appointment to a new clinic-local date and time. Stores the proposal — confirm_pending_action in the patient\'s next message actually moves it.',
    cancel_appointment:
        "Propose cancelling an existing appointment. Stores the proposal — confirm_pending_action in the patient's next message actually cancels.",
    confirm_pending_action:
        'Run the pending action exactly as stored. Takes no arguments. The server executes the saved action and clears the pending slot. Use this when the patient agrees in their reply.',
    discard_pending_action:
        'Clear the pending action without running it. Use this when the patient says no, changes their mind, or wants different details (ask what to change, then propose again).',
} as const;

export const checkAvailabilitySchema = {
    type: 'object',
    properties: {
        serviceId: { type: 'string', description: 'The service id from the system prompt.' },
        practitionerId: {
            type: 'string',
            description: 'Optional. Narrow to one practitioner. Omit to search across all.',
        },
        fromDate: {
            type: 'string',
            description: 'Start date in clinic local time, YYYY-MM-DD. Server converts to UTC.',
        },
        toDate: {
            type: 'string',
            description: 'End date in clinic local time, YYYY-MM-DD (inclusive).',
        },
        preferredTime: {
            type: 'string',
            description: 'Optional HH:MM in clinic local time. If set, slots closest to this time are preferred.',
        },
        partOfDay: {
            type: 'string',
            enum: ['morning', 'afternoon', 'evening'],
            description: 'Optional. Narrow to that part of the local day.',
        },
    },
    required: ['serviceId', 'fromDate', 'toDate'],
} as const;

// Groq-path version: local date/time in the clinic's timezone.
export const bookAppointmentSchema = {
    type: 'object',
    properties: {
        serviceId: { type: 'string' },
        practitionerId: { type: 'string' },
        date: { type: 'string', description: 'Clinic-local date, YYYY-MM-DD.' },
        time: { type: 'string', description: 'Clinic-local time, HH:MM (24h).' },
    },
    required: ['serviceId', 'practitionerId', 'date', 'time'],
} as const;

// MCP-path version: patientId explicit, UTC start (machine-friendly).
export const bookAppointmentMcpSchema = {
    type: 'object',
    properties: {
        patientId: { type: 'string', description: 'The id of the patient the appointment is for.' },
        serviceId: { type: 'string' },
        practitionerId: { type: 'string' },
        startsAtUtc: { type: 'string', description: 'Chosen slot start, ISO 8601 UTC.' },
    },
    required: ['patientId', 'serviceId', 'practitionerId', 'startsAtUtc'],
} as const;

export const rescheduleAppointmentSchema = {
    type: 'object',
    properties: {
        appointmentId: { type: 'string' },
        newDate: { type: 'string', description: 'Clinic-local date, YYYY-MM-DD.' },
        newTime: { type: 'string', description: 'Clinic-local time, HH:MM (24h).' },
    },
    required: ['appointmentId', 'newDate', 'newTime'],
} as const;

export const cancelAppointmentSchema = {
    type: 'object',
    properties: {
        appointmentId: { type: 'string' },
    },
    required: ['appointmentId'],
} as const;

export const confirmPendingActionSchema = {
    type: 'object',
    properties: {},
    required: [],
} as const;

export const discardPendingActionSchema = {
    type: 'object',
    properties: {},
    required: [],
} as const;
