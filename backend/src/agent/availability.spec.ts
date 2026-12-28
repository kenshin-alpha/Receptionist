import { AgentService } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_A = '22222222-2222-4222-8222-222222222222';
const PRACT_B = '33333333-3333-4333-8333-333333333333';

function makeSvc(slots: any[]) {
    const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
    const booking = {
        getAvailableSlots: jest.fn(async () => slots),
    } as any;
    const appointments = { findOne: jest.fn() } as any;
    const convos = {
        appendMessage: jest.fn(async () => ({ id: 'msg-1' })),
        appendAction: jest.fn(),
        getHistoryForLLM: jest.fn(async () => []),
    } as any;
    const convoRepo = { update: jest.fn() } as any;
    return new AgentService(config, booking, convos, appointments, convoRepo);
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

const slot = (startsAt: string, practitionerId: string, practitionerName: string) => ({
    startsAt,
    endsAt: startsAt,
    practitionerId,
    practitionerName,
});

describe('check_availability — useful times', () => {
    it('merges identical start instants across practitioners', async () => {
        const svc = makeSvc([
            slot('2027-01-06T09:00:00Z', PRACT_A, 'Dr A'),
            slot('2027-01-06T09:00:00Z', PRACT_B, 'Dr B'),
            slot('2027-01-06T10:00:00Z', PRACT_A, 'Dr A'),
        ]);
        const r = await (svc as any).runTool(ctx, { id: 'c', pendingAction: null }, 'm', 'check_availability', {
            serviceId: SERVICE_ID,
            fromDate: '2027-01-06',
            toDate: '2027-01-06',
        });
        const starts = r.result.slots.map((s: any) => s.startsAt);
        expect(new Set(starts).size).toBe(starts.length);
        expect(r.result.slots.some((s: any) => new Date(s.startsAt as any).toISOString() === '2027-01-06T10:00:00.000Z')).toBe(true);
    });

    it('with no preferred time, spreads out first/mid/last of the day', async () => {
        const times = ['09:00', '09:30', '10:00', '13:00', '16:00', '16:30', '17:00'].map(
            (t) => `2027-01-06T${t}:00Z`,
        );
        const svc = makeSvc(times.map((s, i) => slot(s, PRACT_A, 'Dr A')));
        const r = await (svc as any).runTool(ctx, { id: 'c', pendingAction: null }, 'm', 'check_availability', {
            serviceId: SERVICE_ID,
            fromDate: '2027-01-06',
            toDate: '2027-01-06',
        });
        const starts = r.result.slots.map((s: any) => new Date(s.startsAt as any).toISOString());
        expect(starts).toContain('2027-01-06T09:00:00.000Z');
        expect(starts).toContain('2027-01-06T17:00:00.000Z');
    });

    it('ranks by preferredTime and reports preferredExact.available', async () => {
        const svc = makeSvc([
            slot('2027-01-06T09:00:00Z', PRACT_A, 'Dr A'),
            slot('2027-01-06T11:00:00Z', PRACT_A, 'Dr A'),
            slot('2027-01-06T14:00:00Z', PRACT_A, 'Dr A'),
        ]);
        const r = await (svc as any).runTool(ctx, { id: 'c', pendingAction: null }, 'm', 'check_availability', {
            serviceId: SERVICE_ID,
            fromDate: '2027-01-06',
            toDate: '2027-01-06',
            preferredTime: '11:00',
        });
        expect(r.result.preferredExact).toEqual({ available: true, label: 'Wednesday 6 January, 11:00' });
        expect(new Date(r.result.slots[0].startsAt as any).toISOString()).toBe('2027-01-06T11:00:00.000Z');
    });

    it('tells the patient when the preferred time is NOT free', async () => {
        const svc = makeSvc([
            slot('2027-01-06T09:00:00Z', PRACT_A, 'Dr A'),
            slot('2027-01-06T14:00:00Z', PRACT_A, 'Dr A'),
        ]);
        const r = await (svc as any).runTool(ctx, { id: 'c', pendingAction: null }, 'm', 'check_availability', {
            serviceId: SERVICE_ID,
            fromDate: '2027-01-06',
            toDate: '2027-01-06',
            preferredTime: '11:00',
        });
        expect(r.result.preferredExact).toEqual({ available: false });
    });

    it('filters to morning / afternoon', async () => {
        const svc = makeSvc([
            slot('2027-01-06T09:00:00Z', PRACT_A, 'Dr A'),
            slot('2027-01-06T14:00:00Z', PRACT_A, 'Dr A'),
            slot('2027-01-06T18:00:00Z', PRACT_A, 'Dr A'),
        ]);
        const r = await (svc as any).runTool(ctx, { id: 'c', pendingAction: null }, 'm', 'check_availability', {
            serviceId: SERVICE_ID,
            fromDate: '2027-01-06',
            toDate: '2027-01-06',
            partOfDay: 'morning',
        });
        const starts = r.result.slots.map((s: any) => new Date(s.startsAt as any).toISOString());
        expect(starts).toEqual(['2027-01-06T09:00:00.000Z']);
    });
});
