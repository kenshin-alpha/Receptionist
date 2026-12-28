import { AgentService } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';
const APPT_ID = '33333333-3333-4333-8333-333333333333';
const STARTS_AT = '2027-01-07T14:30:00.000Z';

const ctx: any = {
    clinicId: 'c',
    patientId: 'p',
    clinicName: 'C',
    clinicTimezone: 'Europe/Dublin',
    practitioners: [],
    services: [],
    upcomingAppointments: [],
};

/**
 * `create` mock also doubles as the "model called again?" probe. We assert
 * it was called exactly ONCE — the code-written reply means we never go
 * back to Groq for the narrating turn.
 */
function stubWithToolCall(toolName: string, args: any) {
    const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
    const booking = {
        book: jest.fn(async () => ({ id: APPT_ID, startsAt: new Date(STARTS_AT), endsAt: new Date() })),
        reschedule: jest.fn(async () => ({ id: APPT_ID, startsAt: new Date(STARTS_AT) })),
        cancel: jest.fn(async () => ({ id: APPT_ID, status: 'cancelled' })),
    } as any;
    const appointments = {
        findOne: jest.fn(async () => ({
            id: APPT_ID,
            clinic: { id: 'c' },
            patient: { id: 'p' },
            startsAt: new Date(STARTS_AT),
        })),
    } as any;
    const convos = {
        appendMessage: jest.fn(async () => ({ id: 'msg-cur' })),
        appendAction: jest.fn(),
        getHistoryForLLM: jest.fn(async () => []),
    } as any;
    const convoRepo = { update: jest.fn() } as any;
    const svc = new AgentService(config, booking, convos, appointments, convoRepo);

    const create = jest.fn(async () => ({
        choices: [
            {
                message: {
                    content: 'The model tried to say this (which should be ignored)',
                    tool_calls: [
                        {
                            id: 't1',
                            function: { name: toolName, arguments: JSON.stringify(args) },
                        },
                    ],
                },
            },
        ],
    }));
    (svc as any).getClient = () => ({ chat: { completions: { create } } });
    return { svc, booking, create };
}

describe('Proposals end the turn in CODE, not in a model-written message', () => {
    it('book_appointment proposal → code-written question; model is called exactly once', async () => {
        const { svc, booking, create } = stubWithToolCall('book_appointment', {
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            date: '2027-01-07',
            time: '14:30',
        });
        const r = await svc.handleMessage(ctx, { id: 'c1', pendingAction: null } as any, 'book me');
        expect(r.reply).toBe('Just to confirm, shall I book Thursday 7 January, 14:30?');
        expect(booking.book).not.toHaveBeenCalled();
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('reschedule_appointment proposal → code-written question; nothing executed', async () => {
        const { svc, booking, create } = stubWithToolCall('reschedule_appointment', {
            appointmentId: APPT_ID,
            newDate: '2027-01-07',
            newTime: '14:30',
        });
        const r = await svc.handleMessage(ctx, { id: 'c1', pendingAction: null } as any, 'move it');
        expect(r.reply).toBe('Just to confirm, shall I reschedule to Thursday 7 January, 14:30?');
        expect(booking.reschedule).not.toHaveBeenCalled();
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('cancel_appointment proposal → code-written question; cancel is NOT called', async () => {
        const { svc, booking, create } = stubWithToolCall('cancel_appointment', {
            appointmentId: APPT_ID,
        });
        const r = await svc.handleMessage(ctx, { id: 'c1', pendingAction: null } as any, 'Please cancel it');
        expect(r.reply).toBe('Just to confirm, shall I cancel Thursday 7 January, 14:30?');
        // The regression we are protecting against — never say "has been cancelled" for a proposal.
        expect(r.reply).not.toMatch(/has been cancelled/i);
        expect(booking.cancel).not.toHaveBeenCalled();
        expect(create).toHaveBeenCalledTimes(1);
    });
});

describe('Successful confirm_pending_action is narrated in CODE', () => {
    const basePending = {
        createdForMessageId: 'msg-prev',
        createdAtIso: new Date().toISOString(),
        label: 'Thursday 7 January, 14:30',
    };

    it('book → "You\'re booked" from code, one Groq call', async () => {
        const { svc, booking, create } = stubWithToolCall('confirm_pending_action', {});
        // No prior matching appointment — force the real booking path.
        (svc as any).appointments = { findOne: jest.fn(async () => null) };
        const convo: any = {
            id: 'c1',
            pendingAction: {
                ...basePending,
                type: 'book',
                serviceId: SERVICE_ID,
                practitionerId: PRACT_ID,
                startsAtUtc: STARTS_AT,
            },
        };
        const r = await svc.handleMessage(ctx, convo, 'yes');
        expect(r.reply).toMatch(/you're booked/i);
        expect(r.reply).toMatch(/Thursday 7 January, 14:30/);
        expect(booking.book).toHaveBeenCalledTimes(1);
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('reschedule → "Rescheduled" from code', async () => {
        const { svc, booking, create } = stubWithToolCall('confirm_pending_action', {});
        const convo: any = {
            id: 'c1',
            pendingAction: {
                ...basePending,
                type: 'reschedule',
                appointmentId: APPT_ID,
                newStartsAtUtc: STARTS_AT,
            },
        };
        const r = await svc.handleMessage(ctx, convo, 'yes');
        expect(r.reply).toMatch(/rescheduled/i);
        expect(booking.reschedule).toHaveBeenCalledTimes(1);
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('cancel → "has been cancelled" from code, only AFTER execution', async () => {
        const { svc, booking, create } = stubWithToolCall('confirm_pending_action', {});
        const convo: any = {
            id: 'c1',
            pendingAction: { ...basePending, type: 'cancel', appointmentId: APPT_ID },
        };
        const r = await svc.handleMessage(ctx, convo, 'yes');
        expect(r.reply).toMatch(/your appointment has been cancelled/i);
        expect(booking.cancel).toHaveBeenCalledTimes(1);
        expect(create).toHaveBeenCalledTimes(1);
    });
});
