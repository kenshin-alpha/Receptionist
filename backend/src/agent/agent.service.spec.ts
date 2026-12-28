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
    const convos = { appendMessage: jest.fn(), appendAction: jest.fn(), getHistoryForLLM: jest.fn() } as any;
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
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/not found for this patient/);
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('cancel refuses an appointment belonging to a different patient', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-OTHER' } },
        ]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/not found for this patient/);
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('reschedule refuses a cross-patient appointment', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-OTHER' } },
        ]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'reschedule_appointment', {
            appointmentId: APPT_ID,
            newStartsAtUtc: '2027-01-05T10:00:00Z',
        });
        expect(result.ok).toBe(false);
        expect(booking.reschedule).not.toHaveBeenCalled();
    });

    it('cancel allows the patient’s own appointment once confirmation is pending', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-A' } },
        ]);
        // First call: proposes the cancel and stores pending — does NOT execute.
        const first = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'cancel_appointment', { appointmentId: APPT_ID });
        expect(first.ok).toBe(true);
        expect(first.result.status).toBe('awaiting_confirmation');
        expect(booking.cancel).not.toHaveBeenCalled();
        // Second call with matching pending: executes.
        const second = await (svc as any).runTool(
            CTX,
            { id: 'c', pendingAction: { type: 'cancel', appointmentId: APPT_ID, label: '' } } as any,
            'cancel_appointment',
            { appointmentId: APPT_ID },
        );
        expect(second.ok).toBe(true);
        expect(booking.cancel).toHaveBeenCalledWith(APPT_ID);
    });

    it('rejects non-UUID args before touching the repo', async () => {
        const { svc } = makeService([]);
        const result = await (svc as any).runTool(CTX, { id: 'c', pendingAction: null } as any, 'cancel_appointment', { appointmentId: 'not-a-uuid' });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/UUID/);
    });
});

describe('AgentService.handleMessage finishWithFallback', () => {
    it('writes a code-based confirmation when the final model call fails after a successful book', async () => {
        const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
        const APPT_ID_LOCAL = '22222222-2222-4222-8222-222222222222';
        const booking = {
            book: jest.fn(async () => ({ id: APPT_ID_LOCAL, startsAt: new Date(), endsAt: new Date() })),
        } as any;
        const apptRepo = { findOne: jest.fn() } as any;
        const savedReplies: string[] = [];
        const convos = {
            appendMessage: jest.fn(async (_c: any, role: string, content: string) => {
                if (role === 'agent') savedReplies.push(content);
            }),
            appendAction: jest.fn(),
            getHistoryForLLM: jest.fn(async () => []),
        } as any;

        const svc = new AgentService(config, booking, convos, apptRepo, { update: jest.fn() } as any);

        let call = 0;
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: async () => {
                        call++;
                        if (call === 1) {
                            return {
                                choices: [
                                    {
                                        message: {
                                            content: null,
                                            tool_calls: [
                                                {
                                                    id: 't1',
                                                    function: {
                                                        name: 'book_appointment',
                                                        arguments: JSON.stringify({
                                                            serviceId: '11111111-1111-4111-8111-111111111111',
                                                            practitionerId: '11111111-1111-4111-8111-111111111112',
                                                            startsAtUtc: '2027-07-01T09:00:00Z',
                                                        }),
                                                    },
                                                },
                                            ],
                                        },
                                    },
                                ],
                            };
                        }
                        throw Object.assign(new Error('timed out'), { status: 408 });
                    },
                },
            },
        });

        const result = await svc.handleMessage(
            {
                clinicId: 'c',
                patientId: 'p',
                clinicName: 'C',
                clinicTimezone: 'Europe/Dublin',
                practitioners: [],
                services: [],
                upcomingAppointments: [],
            } as any,
            {
                id: 'conv-fallback',
                pendingAction: {
                    type: 'book',
                    serviceId: '11111111-1111-4111-8111-111111111111',
                    practitionerId: '11111111-1111-4111-8111-111111111112',
                    startsAtUtc: '2027-07-01T09:00:00Z',
                    label: 'x',
                },
            } as any,
            'confirm',
        );

        expect(result.reply).toMatch(/booked/i);
        expect(savedReplies).toHaveLength(1);
        expect(booking.book).toHaveBeenCalledTimes(1);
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
