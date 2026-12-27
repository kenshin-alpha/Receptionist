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
    return { svc: new AgentService(config, booking, convos, apptRepo), booking };
}

const APPT_ID = '11111111-1111-4111-8111-111111111111';

describe('AgentService.runTool tenant+patient isolation', () => {
    it('cancel refuses an appointment from a different clinic', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-OTHER' }, patient: { id: 'patient-A' } },
        ]);
        const result = await (svc as any).runTool(CTX, 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/not found for this patient/);
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('cancel refuses an appointment belonging to a different patient', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-OTHER' } },
        ]);
        const result = await (svc as any).runTool(CTX, 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/not found for this patient/);
        expect(booking.cancel).not.toHaveBeenCalled();
    });

    it('reschedule refuses a cross-patient appointment', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-OTHER' } },
        ]);
        const result = await (svc as any).runTool(CTX, 'reschedule_appointment', {
            appointmentId: APPT_ID,
            newStartsAtUtc: '2027-01-05T10:00:00Z',
        });
        expect(result.ok).toBe(false);
        expect(booking.reschedule).not.toHaveBeenCalled();
    });

    it('cancel allows the patient’s own appointment', async () => {
        const { svc, booking } = makeService([
            { id: APPT_ID, clinic: { id: 'clinic-A' }, patient: { id: 'patient-A' } },
        ]);
        const result = await (svc as any).runTool(CTX, 'cancel_appointment', { appointmentId: APPT_ID });
        expect(result.ok).toBe(true);
        expect(booking.cancel).toHaveBeenCalledWith(APPT_ID);
    });

    it('rejects non-UUID args before touching the repo', async () => {
        const { svc } = makeService([]);
        const result = await (svc as any).runTool(CTX, 'cancel_appointment', { appointmentId: 'not-a-uuid' });
        expect(result.ok).toBe(false);
        expect(result.result.error).toMatch(/UUID/);
    });
});
