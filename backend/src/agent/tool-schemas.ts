// Shared JSON Schema definitions for the four booking tools.
// Both the Groq tool-calling path (src/agent/tools.ts) and the MCP server
// (src/mcp/) consume these so the two paths never drift.

export const toolDescriptions = {
    check_availability:
        'Find free appointment slots for a given service within a date range. Use this before offering times. Returns UTC start times tagged with the practitioner who is free.',
    book_appointment:
        'Create a new appointment. Only call this after the patient confirms a specific slot you offered. The practitionerId must come from the check_availability result for that slot.',
    reschedule_appointment:
        'Move an existing appointment. Only after the patient confirms the new time. appointmentId must be a real id from the upcoming-appointments list in the system prompt.',
    cancel_appointment:
        "Cancel an existing appointment. Confirm with the patient first — this can't be undone. appointmentId must come from the upcoming-appointments list.",
} as const;

export const checkAvailabilitySchema = {
    type: 'object',
    properties: {
        serviceId: {
            type: 'string',
            description: 'The service id from the system prompt.',
        },
        practitionerId: {
            type: 'string',
            description:
                'Optional. Narrow to a single practitioner. Omit to search across all practitioners in the clinic.',
        },
        fromUtc: { type: 'string', description: 'Start of search window, ISO 8601 UTC.' },
        toUtc: { type: 'string', description: 'End of search window, ISO 8601 UTC (exclusive).' },
    },
    required: ['serviceId', 'fromUtc', 'toUtc'],
} as const;

// Groq-path version: patientId is injected from the conversation context.
export const bookAppointmentSchema = {
    type: 'object',
    properties: {
        serviceId: { type: 'string' },
        practitionerId: { type: 'string' },
        startsAtUtc: { type: 'string', description: 'Chosen slot start, ISO 8601 UTC.' },
    },
    required: ['serviceId', 'practitionerId', 'startsAtUtc'],
} as const;

// MCP-path version: patientId must be provided explicitly (no conversation context).
export const bookAppointmentMcpSchema = {
    type: 'object',
    properties: {
        patientId: {
            type: 'string',
            description: 'The id of the patient the appointment is for.',
        },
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
        newStartsAtUtc: { type: 'string' },
    },
    required: ['appointmentId', 'newStartsAtUtc'],
} as const;

export const cancelAppointmentSchema = {
    type: 'object',
    properties: {
        appointmentId: { type: 'string' },
    },
    required: ['appointmentId'],
} as const;
