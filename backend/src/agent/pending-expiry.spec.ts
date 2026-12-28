import { AgentService, PENDING_ACTION_TTL_MS } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';

function makeSvc(pending: any) {
    const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
    const booking = {
        book: jest.fn(async () => ({ id: 'a', startsAt: new Date(), endsAt: new Date() })),
        reschedule: jest.fn(),
        cancel: jest.fn(),
    } as any;
    const appointments = { findOne: jest.fn(async () => null) } as any;
    const convos = {
        appendMessage: jest.fn(async () => ({ id: 'msg-cur' })),
        appendAction: jest.fn(),
        getHistoryForLLM: jest.fn(async () => []),
    } as any;
    const convoRepo = { update: jest.fn() } as any;
    const svc = new AgentService(config, booking, convos, appointments, convoRepo);
    const convo: any = { id: 'conv1', pendingAction: pending };
    return { svc, convo, booking };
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

describe('pending action scoping — bypass protection', () => {
    it('refuses confirm when the pending was created by the CURRENT message', async () => {
        const { svc, convo, booking } = makeSvc({
            type: 'book',
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            startsAtUtc: '2027-01-06T11:00:00Z',
            label: 'x',
            createdForMessageId: 'msg-cur', // same as current message
            createdAtIso: new Date().toISOString(),
        });
        const r = await (svc as any).runTool(ctx, convo, 'msg-cur', 'confirm_pending_action', {});
        expect(r.ok).toBe(false);
        expect(r.result.error).toMatch(/current patient message/i);
        expect(booking.book).not.toHaveBeenCalled();
    });

    it('allows confirm when the pending was created by a PRIOR message', async () => {
        const { svc, convo, booking } = makeSvc({
            type: 'book',
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            startsAtUtc: '2027-01-06T11:00:00Z',
            label: 'x',
            createdForMessageId: 'msg-prev',
            createdAtIso: new Date().toISOString(),
        });
        const r = await (svc as any).runTool(ctx, convo, 'msg-cur', 'confirm_pending_action', {});
        expect(r.ok).toBe(true);
        expect(booking.book).toHaveBeenCalledTimes(1);
    });

    it('refuses confirm when the pending is older than 15 minutes', async () => {
        const stale = new Date(Date.now() - PENDING_ACTION_TTL_MS - 1000).toISOString();
        const { svc, convo, booking } = makeSvc({
            type: 'book',
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            startsAtUtc: '2027-01-06T11:00:00Z',
            label: 'x',
            createdForMessageId: 'msg-prev',
            createdAtIso: stale,
        });
        const r = await (svc as any).runTool(ctx, convo, 'msg-cur', 'confirm_pending_action', {});
        expect(r.ok).toBe(false);
        expect(r.result.error).toMatch(/expired|older/i);
        expect(booking.book).not.toHaveBeenCalled();
    });
});
