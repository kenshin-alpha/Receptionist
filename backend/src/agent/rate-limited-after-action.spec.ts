import { AgentService } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';
const APPT_ID = '33333333-3333-4333-8333-333333333333';
const STARTS_AT = '2027-01-06T11:00:00.000Z';

const ctx: any = {
    clinicId: 'c',
    patientId: 'p',
    clinicName: 'C',
    clinicTimezone: 'Europe/Dublin',
    practitioners: [],
    services: [],
    upcomingAppointments: [],
};

function stub(booking: any) {
    const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
    const appointments = { findOne: jest.fn(async () => null) } as any;
    const convos = {
        appendMessage: jest.fn(async () => ({ id: 'msg-cur' })),
        appendAction: jest.fn(),
        getHistoryForLLM: jest.fn(async () => []),
    } as any;
    const convoRepo = { update: jest.fn() } as any;
    return new AgentService(config, booking, convos, appointments, convoRepo);
}

/**
 * Model behaviour fixture: first call issues a tool_call we specify,
 * every later call throws 429. Used to simulate Groq's limit arriving
 * BETWEEN the tool call that landed the side effect and the narrating
 * call that would have written the reply.
 */
function fakeGroq(toolName: string, args: any) {
    let i = 0;
    return () => ({
        chat: {
            completions: {
                create: async () => {
                    i++;
                    if (i === 1) {
                        return {
                            choices: [
                                {
                                    message: {
                                        content: null,
                                        tool_calls: [
                                            {
                                                id: 't1',
                                                function: { name: toolName, arguments: JSON.stringify(args) },
                                            },
                                        ],
                                    },
                                },
                            ],
                        };
                    }
                    throw Object.assign(new Error('rate limited'), { status: 429 });
                },
            },
        },
    });
}

const pendingBook = {
    type: 'book' as const,
    serviceId: SERVICE_ID,
    practitionerId: PRACT_ID,
    startsAtUtc: STARTS_AT,
    label: 'Wednesday 6 January, 11:00',
    createdForMessageId: 'msg-prev',
    createdAtIso: new Date().toISOString(),
};
const pendingReschedule = {
    type: 'reschedule' as const,
    appointmentId: APPT_ID,
    newStartsAtUtc: STARTS_AT,
    label: 'Wednesday 6 January, 11:00',
    createdForMessageId: 'msg-prev',
    createdAtIso: new Date().toISOString(),
};
const pendingCancel = {
    type: 'cancel' as const,
    appointmentId: APPT_ID,
    label: 'Wednesday 6 January, 11:00',
    createdForMessageId: 'msg-prev',
    createdAtIso: new Date().toISOString(),
};

describe('Groq 429 does NOT mask a side effect that already happened this turn', () => {
    it('after confirm_pending_action booked: reply is "You\'re booked", rateLimited falsy', async () => {
        const booking = {
            book: jest.fn(async () => ({ id: APPT_ID, startsAt: new Date(STARTS_AT), endsAt: new Date() })),
        } as any;
        const svc = stub(booking);
        (svc as any).getClient = fakeGroq('confirm_pending_action', {});
        const result = await svc.handleMessage(ctx, { id: 'c1', pendingAction: pendingBook } as any, 'yes');
        expect(result.reply).toMatch(/booked/i);
        expect(result.rateLimited).toBeFalsy();
        expect(booking.book).toHaveBeenCalledTimes(1);
    });

    it('after confirm_pending_action rescheduled: reply says rescheduled, rateLimited falsy', async () => {
        const booking = {
            reschedule: jest.fn(async () => ({ id: APPT_ID, startsAt: new Date(STARTS_AT) })),
        } as any;
        const svc = stub(booking);
        // assertAppointmentForPatient needs to find the row — monkey-patch through appointments.findOne.
        (svc as any).appointments = {
            findOne: jest.fn(async () => ({
                id: APPT_ID,
                clinic: { id: 'c' },
                patient: { id: 'p' },
                startsAt: new Date(STARTS_AT),
            })),
        };
        (svc as any).getClient = fakeGroq('confirm_pending_action', {});
        const result = await svc.handleMessage(ctx, { id: 'c1', pendingAction: pendingReschedule } as any, 'yes');
        expect(result.reply).toMatch(/rescheduled/i);
        expect(result.rateLimited).toBeFalsy();
        expect(booking.reschedule).toHaveBeenCalledTimes(1);
    });

    it('after confirm_pending_action cancelled: reply says cancelled, rateLimited falsy', async () => {
        const booking = {
            cancel: jest.fn(async () => ({ id: APPT_ID, status: 'cancelled' })),
        } as any;
        const svc = stub(booking);
        (svc as any).appointments = {
            findOne: jest.fn(async () => ({
                id: APPT_ID,
                clinic: { id: 'c' },
                patient: { id: 'p' },
                startsAt: new Date(STARTS_AT),
            })),
        };
        (svc as any).getClient = fakeGroq('confirm_pending_action', {});
        const result = await svc.handleMessage(ctx, { id: 'c1', pendingAction: pendingCancel } as any, 'yes');
        expect(result.reply).toMatch(/cancelled/i);
        expect(result.rateLimited).toBeFalsy();
        expect(booking.cancel).toHaveBeenCalledTimes(1);
    });

    it('after a proposal that stored a pending action: reply is the confirmation question, rateLimited falsy', async () => {
        const booking = { book: jest.fn() } as any;
        const svc = stub(booking);
        (svc as any).getClient = fakeGroq('book_appointment', {
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            date: '2027-01-06',
            time: '11:00',
        });
        const result = await svc.handleMessage(ctx, { id: 'c1', pendingAction: null } as any, 'book Wednesday');
        expect(result.reply).toMatch(/shall i|confirm|would you like/i);
        expect(result.reply).toMatch(/Wednesday 6 January, 11:00/);
        expect(result.rateLimited).toBeFalsy();
        expect(booking.book).not.toHaveBeenCalled();
    });

    it('still uses the busy message when a 429 happens with no side effect and no proposal', async () => {
        const svc = stub({});
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: async () => {
                        throw Object.assign(new Error('rate limited'), { status: 429 });
                    },
                },
            },
        });
        const result = await svc.handleMessage(ctx, { id: 'c1', pendingAction: null } as any, 'hi');
        expect(result.reply).toBe('The demo is busy. Please try again in about a minute.');
        expect(result.rateLimited).toBe(true);
    });
});
