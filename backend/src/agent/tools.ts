export const tools = [
    {
        type: 'function' as const,
        function: {
            name: 'check_availability',
            description:
                'Find free appointment slots for a given service within a date range. Use this before offering times. Returns UTC start times tagged with the practitioner who is free.',
            parameters: {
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
            },
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'book_appointment',
            description:
                'Create a new appointment. Only call this after the patient confirms a specific slot you offered. The practitionerId must come from the check_availability result for that slot.',
            parameters: {
                type: 'object',
                properties: {
                    serviceId: { type: 'string' },
                    practitionerId: { type: 'string' },
                    startsAtUtc: { type: 'string', description: 'Chosen slot start, ISO 8601 UTC.' },
                },
                required: ['serviceId', 'practitionerId', 'startsAtUtc'],
            },
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'reschedule_appointment',
            description:
                'Move an existing appointment. Only after the patient confirms the new time. appointmentId must be a real id from the upcoming-appointments list in the system prompt.',
            parameters: {
                type: 'object',
                properties: {
                    appointmentId: { type: 'string' },
                    newStartsAtUtc: { type: 'string' },
                },
                required: ['appointmentId', 'newStartsAtUtc'],
            },
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'cancel_appointment',
            description:
                "Cancel an existing appointment. Confirm with the patient first — this can't be undone. appointmentId must come from the upcoming-appointments list.",
            parameters: {
                type: 'object',
                properties: {
                    appointmentId: { type: 'string' },
                },
                required: ['appointmentId'],
            },
        },
    },
];

export type ToolName =
    | 'check_availability'
    | 'book_appointment'
    | 'reschedule_appointment'
    | 'cancel_appointment';
