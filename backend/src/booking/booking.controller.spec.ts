import { NotFoundException } from '@nestjs/common';
import { BookingController } from './booking.controller';

function repoOf<T>(rows: T[] = []) {
    return {
        findOne: jest.fn(async (opts: any) => {
            const id = opts?.where?.id;
            return rows.find((r: any) => r.id === id) ?? null;
        }),
    } as any;
}

const SESSION_CLINIC = 'clinic-session';
const OTHER_CLINIC = 'clinic-other';

function makeController(opts: {
    service?: { id: string; clinic: { id: string } };
    practitioner?: { id: string; clinic: { id: string } };
    patient?: { id: string; clinic: { id: string } };
    appointment?: { id: string; clinic: { id: string } };
}) {
    const booking = {
        getAvailableSlots: jest.fn(async () => []),
        book: jest.fn(async () => ({ id: 'new-appt' })),
        cancel: jest.fn(async () => ({ id: 'a' })),
        reschedule: jest.fn(async () => ({ id: 'a' })),
    } as any;
    return new BookingController(
        booking,
        repoOf(opts.appointment ? [opts.appointment] : []),
        repoOf(opts.patient ? [opts.patient] : []),
        repoOf(opts.practitioner ? [opts.practitioner] : []),
        repoOf(opts.service ? [opts.service] : []),
    );
}

describe('BookingController tenant isolation', () => {
    it('cancel rejects an appointment that belongs to another clinic', async () => {
        const ctrl = makeController({
            appointment: { id: 'a1', clinic: { id: OTHER_CLINIC } },
        });
        await expect(ctrl.cancel(SESSION_CLINIC, 'a1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('reschedule rejects an appointment that belongs to another clinic', async () => {
        const ctrl = makeController({
            appointment: { id: 'a1', clinic: { id: OTHER_CLINIC } },
        });
        await expect(
            ctrl.reschedule(SESSION_CLINIC, 'a1', { startsAt: new Date().toISOString() } as any),
        ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('book rejects when the service belongs to another clinic', async () => {
        const ctrl = makeController({
            service: { id: 'svc', clinic: { id: OTHER_CLINIC } },
            practitioner: { id: 'p', clinic: { id: SESSION_CLINIC } },
            patient: { id: 'pt', clinic: { id: SESSION_CLINIC } },
        });
        await expect(
            ctrl.book(SESSION_CLINIC, {
                serviceId: 'svc',
                practitionerId: 'p',
                patientId: 'pt',
                startsAt: new Date().toISOString(),
            } as any),
        ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('book rejects when the patient belongs to another clinic', async () => {
        const ctrl = makeController({
            service: { id: 'svc', clinic: { id: SESSION_CLINIC } },
            practitioner: { id: 'p', clinic: { id: SESSION_CLINIC } },
            patient: { id: 'pt', clinic: { id: OTHER_CLINIC } },
        });
        await expect(
            ctrl.book(SESSION_CLINIC, {
                serviceId: 'svc',
                practitionerId: 'p',
                patientId: 'pt',
                startsAt: new Date().toISOString(),
            } as any),
        ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('availability rejects when the service belongs to another clinic', async () => {
        const ctrl = makeController({
            service: { id: 'svc', clinic: { id: OTHER_CLINIC } },
        });
        await expect(
            ctrl.availability(SESSION_CLINIC, {
                serviceId: 'svc',
                from: new Date().toISOString(),
                to: new Date(Date.now() + 86400_000).toISOString(),
            } as any),
        ).rejects.toBeInstanceOf(NotFoundException);
    });
});
