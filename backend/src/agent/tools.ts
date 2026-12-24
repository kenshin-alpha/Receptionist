import {
    bookAppointmentSchema,
    cancelAppointmentSchema,
    checkAvailabilitySchema,
    rescheduleAppointmentSchema,
    toolDescriptions,
} from './tool-schemas';

export const tools = [
    {
        type: 'function' as const,
        function: {
            name: 'check_availability',
            description: toolDescriptions.check_availability,
            parameters: checkAvailabilitySchema,
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'book_appointment',
            description: toolDescriptions.book_appointment,
            parameters: bookAppointmentSchema,
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'reschedule_appointment',
            description: toolDescriptions.reschedule_appointment,
            parameters: rescheduleAppointmentSchema,
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'cancel_appointment',
            description: toolDescriptions.cancel_appointment,
            parameters: cancelAppointmentSchema,
        },
    },
];

export type ToolName =
    | 'check_availability'
    | 'book_appointment'
    | 'reschedule_appointment'
    | 'cancel_appointment';
