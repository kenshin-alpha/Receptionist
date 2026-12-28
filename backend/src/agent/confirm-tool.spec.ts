import { AgentService } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';
const APPT_ID = '33333333-3333-4333-8333-333333333333';

function stubs() {
    const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
    const booking = {
        book: jest.fn(async () => ({ id: APPT_ID, startsAt: new Date('2027-01-06T11:00:00Z'), endsAt: new Date() })),
    } as any;
    const appointments = { findOne: jest.fn(async () => null) } as any;
    const convos = {
        appendMessage: jest.fn(async () => ({ id: 'msg-current' })),
        appendAction: jest.fn(),
        getHistoryForLLM: jest.fn(async () => []),
    } as any;
    const convoRepo = { update: jest.fn() } as any;
    return { config, booking, appointments, convos, convoRepo };
}

const ctx: any = {
    clinicId: 'c',
    patientId: 'p',
    clinicName: 'C',
    clinicTimezone: 'Europe/Dublin',
    practitioners: [],
    services: [],
    upcomingAppointments: [],
};

const PAST = new Date(Date.now() - 60_000).toISOString(); // 1 min ago, same convo turn is prev msg

describe('confirm_pending_action tool', () => {
    it('executes the saved action — the model cannot change any of its fields', async () => {
        const { config, booking, appointments, convos, convoRepo } = stubs();
        const convo: any = {
            id: 'conv1',
            pendingAction: {
                type: 'book',
                serviceId: SERVICE_ID,
                practitionerId: PRACT_ID,
                startsAtUtc: '2027-01-06T11:00:00Z',
                label: 'Wednesday 6 January, 11:00',
                createdForMessageId: 'msg-prev',
                createdAtIso: PAST,
            },
        };
        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        // Model says "yes" via the no-args confirm tool.
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: jest.fn(async () => ({
                        choices: [
                            {
                                message: {
                                    content: null,
                                    tool_calls: [
                                        {
                                            id: 't1',
                                            function: { name: 'confirm_pending_action', arguments: '{}' },
                                        },
                                    ],
                                },
                            },
                        ],
                    })),
                },
            },
        });
        const first = await (svc as any).runTool(ctx, convo, 'msg-current', 'confirm_pending_action', {});
        expect(first.ok).toBe(true);
        expect(booking.book).toHaveBeenCalledWith({
            clinicId: 'c',
            patientId: 'p',
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            startsAtUtc: new Date('2027-01-06T11:00:00Z'),
        });
        expect(convoRepo.update).toHaveBeenCalledWith({ id: 'conv1' }, { pendingAction: null });
    });

    it('refuses when there is no pending action', async () => {
        const { config, booking, appointments, convos, convoRepo } = stubs();
        const convo: any = { id: 'conv1', pendingAction: null };
        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        const r = await (svc as any).runTool(ctx, convo, 'msg-current', 'confirm_pending_action', {});
        expect(r.ok).toBe(false);
        expect(r.result.error).toMatch(/no pending action/i);
        expect(booking.book).not.toHaveBeenCalled();
    });
});

describe('discard_pending_action tool', () => {
    it('clears the pending action', async () => {
        const { config, booking, appointments, convos, convoRepo } = stubs();
        const convo: any = {
            id: 'conv1',
            pendingAction: {
                type: 'book',
                serviceId: SERVICE_ID,
                practitionerId: PRACT_ID,
                startsAtUtc: '2027-01-06T11:00:00Z',
                label: 'x',
                createdForMessageId: 'msg-prev',
                createdAtIso: PAST,
            },
        };
        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        const r = await (svc as any).runTool(ctx, convo, 'msg-current', 'discard_pending_action', {});
        expect(r.ok).toBe(true);
        expect(convoRepo.update).toHaveBeenCalledWith({ id: 'conv1' }, { pendingAction: null });
        expect(booking.book).not.toHaveBeenCalled();
    });
});
