import { AgentService, localDateTimeToUtc, formatSlotLabel } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';
const APPT_ID = '33333333-3333-4333-8333-333333333333';

describe('localDateTimeToUtc (Luxon)', () => {
    it('winter Dublin (UTC+0): 11:00 on 6 January → 11:00Z', () => {
        const utc = localDateTimeToUtc('2027-01-06', '11:00', 'Europe/Dublin');
        expect(utc.toISOString()).toBe('2027-01-06T11:00:00.000Z');
    });

    it('summer Dublin (UTC+1): 11:00 on 2 July → 10:00Z', () => {
        const utc = localDateTimeToUtc('2027-07-02', '11:00', 'Europe/Dublin');
        expect(utc.toISOString()).toBe('2027-07-02T10:00:00.000Z');
    });
});

describe('book_appointment proposes with server-computed UTC and server label', () => {
    function svc() {
        const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
        const booking = {
            book: jest.fn(async () => ({ id: APPT_ID, startsAt: new Date('2027-01-06T11:00:00Z'), endsAt: new Date() })),
        } as any;
        const appointments = { findOne: jest.fn(async () => null) } as any;
        const convos = {
            appendMessage: jest.fn(async () => ({ id: 'msg-cur' })),
            appendAction: jest.fn(),
            getHistoryForLLM: jest.fn(async () => []),
        } as any;
        const convoRepo = { update: jest.fn() } as any;
        return { instance: new AgentService(config, booking, convos, appointments, convoRepo), booking, convoRepo };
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

    it('winter 11:00 Dublin: proposal label is 11:00 and UTC stored is 11:00Z', async () => {
        const { instance, convoRepo } = svc();
        const convo: any = { id: 'c1', pendingAction: null };
        const r = await (instance as any).runTool(ctx, convo, 'msg-A', 'book_appointment', {
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            date: '2027-01-06',
            time: '11:00',
        });
        expect(r.ok).toBe(true);
        expect(r.result.label).toBe('Wednesday 6 January, 11:00');
        expect(convoRepo.update).toHaveBeenCalledWith(
            { id: 'c1' },
            expect.objectContaining({
                pendingAction: expect.objectContaining({ startsAtUtc: '2027-01-06T11:00:00.000Z' }),
            }),
        );
    });

    it('summer 11:00 Dublin: proposal label is 11:00 and UTC stored is 10:00Z', async () => {
        const { instance, convoRepo } = svc();
        const convo: any = { id: 'c2', pendingAction: null };
        const r = await (instance as any).runTool(ctx, convo, 'msg-A', 'book_appointment', {
            serviceId: SERVICE_ID,
            practitionerId: PRACT_ID,
            date: '2027-07-02',
            time: '11:00',
        });
        expect(r.ok).toBe(true);
        expect(r.result.label).toBe('Friday 2 July, 11:00');
        expect(convoRepo.update).toHaveBeenCalledWith(
            { id: 'c2' },
            expect.objectContaining({
                pendingAction: expect.objectContaining({ startsAtUtc: '2027-07-02T10:00:00.000Z' }),
            }),
        );
    });

    it('confirm_pending_action reports the server-computed label', async () => {
        const { instance, booking } = svc();
        const convo: any = {
            id: 'c3',
            pendingAction: {
                type: 'book',
                serviceId: SERVICE_ID,
                practitionerId: PRACT_ID,
                startsAtUtc: '2027-01-06T11:00:00.000Z',
                label: 'Wednesday 6 January, 11:00',
                createdForMessageId: 'msg-prev',
                createdAtIso: new Date().toISOString(),
            },
        };
        const r = await (instance as any).runTool(ctx, convo, 'msg-cur', 'confirm_pending_action', {});
        expect(r.ok).toBe(true);
        expect(r.result.label).toBe('Wednesday 6 January, 11:00');
        expect(booking.book).toHaveBeenCalledWith(
            expect.objectContaining({ startsAtUtc: new Date('2027-01-06T11:00:00.000Z') }),
        );
    });

    it('formatSlotLabel matches the local wall-clock (no TZ drift)', () => {
        expect(formatSlotLabel('2027-01-06T11:00:00Z', 'Europe/Dublin')).toBe('Wednesday 6 January, 11:00');
        expect(formatSlotLabel('2027-07-02T10:00:00Z', 'Europe/Dublin')).toBe('Friday 2 July, 11:00');
    });
});
