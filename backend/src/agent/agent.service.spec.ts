import { AgentService } from './agent.service';

/**
 * These tests focus on runTool's tenant+patient isolation — they do NOT
 * exercise Groq. We invoke runTool directly via (svc as any).runTool.
 */

const CTX = {
    clinicId: 'clinic-A',
    patientId: 'patient-A',
    clinicName: 'A',
    clinicTimezone: 'Europe/Dublin',
    practitioners: [],
    services: [],
    upcomingAppointments: [],
} as any;

function makeService(appointments: any[]) {
    const config = { get: () => undefined, getOrThrow: () => 'x' } as any;
    const booking = {
        getAvailableSlots: jest.fn(async () => []),
        book: jest.fn(async () => ({ id: 'a' })),
        reschedule: jest.fn(async () => ({ id: 'a', startsAt: new Date() })),
        cancel: jest.fn(async () => ({ id: 'a', status: 'cancelled' })),
    } as any;
    const convos = { appendMessage: jest.fn(async () => ({ id: 'msg-1' })), appendAction: jest.fn(), getHistoryForLLM: jest.fn() } as any;
    const apptRepo = {
        findOne: jest.fn(async (opts: any) => {
            const id = opts?.where?.id;
            return appointments.find((a) => a.id === id) ?? null;
        }),
    } as any;
    return { svc: new AgentService(config, booking, convos, apptRepo, { update: jest.fn() } as any), booking };
}

const APPT_ID = '11111111-1111-4111-8111-111111111111';

describe('AgentService.runTool tenant+patient isolation', () => {
    it('cancel refuses an appointment from a different clinic', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-OTHER' }, patient: { id: 'patient-A' } },
        ]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'msg-A', 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/not found for this patient/);
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('cancel refuses an appointment belonging to a different patient', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-OTHER' } },
        ]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'msg-A', 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/not found for this patient/);
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('reschedule refuses a cross-patient appointment', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-OTHER' } },
        ]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'msg-A', 'reschedule_appointment', {
            appointmentId: APPT_ID,
            newDate: '2027-01-05',
            newTime: '10:00',
        });
        expect(result.ok).toBe(false);
        expect(booking.reschedule).not.toHaveBeenCalled();
    });

    it('cancel proposes a pending action and does not execute directly', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-A' } },
        ]);
        const first = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'msg-A', 'cancel_appointment', { appointmentId: APPT_ID });
        expect(first.ok).toBe(true);
        expect(first.result.status).toBe('awaiting_confirmation');
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('rejects non-UUID args before touching the repo', async () => {
        const { svc } = makeService([]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'msg-A', 'cancel_appointment', { appointmentId: 'not-a-uuid' });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/UUID/);
    });
});

describe('AgentService.handleMessage does not duplicate the user message', () => {
    it('sends history exactly once to the LLM', async () => {
        const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
        const booking = {} as any;
        const apptRepo = { findOne: jest.fn() } as any;

        // Fake convos: appendMessage no-ops, getHistoryForLLM returns the
        // message we just appended (what the real service does via the DB).
        let appended = '';
        const convos = {
            appendMessage: jest.fn(async (_c: any, _r: any, content: string) => {
                appended = content;
                return { id: 'msg-1' };
            }),
            appendAction: jest.fn(),
            getHistoryForLLM: jest.fn(async () => [{ role: 'user', content: appended }]),
        } as any;

        const svc = new AgentService(config, booking, convos, apptRepo, { update: jest.fn() } as any);

        // Stub out Groq by capturing the messages passed to chat.completions.create.
        const seen: any[][] = [];
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: async (args: any) => {
                        seen.push(args.messages);
                        return { choices: [{ message: { content: 'ok' } }] };
                    },
                },
            },
        });

        await svc.handleMessage(
            {
                clinicId: 'c',
                patientId: 'p',
                clinicName: 'C',
                clinicTimezone: 'Europe/Dublin',
                practitioners: [],
                services: [],
                upcomingAppointments: [],
            } as any,
            {} as any,
            'Hello, I would like an appointment.',
        );

        const sent = seen[0];
        const userMsgs = sent.filter((m: any) => m.role === 'user');
        expect(userMsgs).toHaveLength(1);
        expect(userMsgs[0].content).toBe('Hello, I would like an appointment.');
    });
});
