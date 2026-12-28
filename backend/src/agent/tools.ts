import {
    bookAppointmentSchema,
    cancelAppointmentSchema,
    checkAvailabilitySchema,
    confirmPendingActionSchema,
    discardPendingActionSchema,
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
    {
        type: 'function' as const,
        function: {
            name: 'confirm_pending_action',
            description: toolDescriptions.confirm_pending_action,
            parameters: confirmPendingActionSchema,
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'discard_pending_action',
            description: toolDescriptions.discard_pending_action,
            parameters: discardPendingActionSchema,
        },
    },
];

export type ToolName =
    | 'check_availability'
    | 'book_appointment'
    | 'reschedule_appointment'
    | 'cancel_appointment'
    | 'confirm_pending_action'
    | 'discard_pending_action';
