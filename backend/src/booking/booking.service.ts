import { ConflictException, Injectable, NotFoundException, Inject, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThanOrEqual } from 'typeorm';
import { DateTime, Interval } from 'luxon';

import { Clinic } from '../entities/clinic.entity';
import { ClinicHours } from '../entities/clinic-hours.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { NotificationsService } from '../notifications/notifications.service';

export interface AvailabilityQuery {
    clinicId: string;
    practitionerId?: string;
    serviceId: string;
    fromUtc: Date;
    toUtc: Date;
    stepMinutes?: number;
}

export interface Slot {
    startsAt: Date;
    endsAt: Date;
    practitionerId: string;
    practitionerName: string;
}

@Injectable()
export class BookingService {
    constructor(
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
        @InjectRepository(ClinicHours) private readonly hours: Repository<ClinicHours>,
        @InjectRepository(Service) private readonly services: Repository<Service>,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
        @InjectRepository(Practitioner) private readonly practitioners: Repository<Practitioner>,
        @Optional() @Inject(NotificationsService) private readonly notifications?: NotificationsService,
    ) {}

    async listAppointments(clinicId: string, fromUtc?: Date): Promise<Appointment[]> {
        return this.appointments.find({
            where: {
                clinic: { id: clinicId },
                ...(fromUtc ? { startsAt: MoreThanOrEqual(fromUtc) } : {}),
            },
            relations: { patient: true, practitioner: true, service: true },
            order: { startsAt: 'ASC' },
        });
    }

    async getAvailableSlots(q: AvailabilityQuery): Promise<Slot[]> {
        const step = q.stepMinutes ?? 15;

        const clinic = await this.clinics.findOneBy({ id: q.clinicId });
        if (!clinic) throw new NotFoundException('Clinic not found');

        const service = await this.services.findOneBy({ id: q.serviceId });
        if (!service) throw new NotFoundException('Service not found');

        const practitionerRows = q.practitionerId
            ? await this.practitioners.find({ where: { id: q.practitionerId, clinic: { id: q.clinicId } } })
            : await this.practitioners.find({ where: { clinic: { id: q.clinicId } } });

        if (practitionerRows.length === 0) return [];

        const hoursRows = await this.hours.find({ where: { clinic: { id: q.clinicId } } });
        const hoursByDay = new Map<number, { opensAt: string; closesAt: string }[]>();
        for (const h of hoursRows) {
            const list = hoursByDay.get(h.dayOfWeek) ?? [];
            list.push({ opensAt: h.opensAt, closesAt: h.closesAt });
            hoursByDay.set(h.dayOfWeek, list);
        }

        const allBusy = await this.appointments.find({
            where: {
                clinic: { id: q.clinicId },
                status: 'booked',
                startsAt: Between(q.fromUtc, q.toUtc),
            },
            relations: { practitioner: true },
        });
        const busyByPract = new Map<string, Interval[]>();
        for (const a of allBusy) {
            const pid = a.practitioner.id;
            const list = busyByPract.get(pid) ?? [];
            list.push(Interval.fromDateTimes(a.startsAt, a.endsAt));
            busyByPract.set(pid, list);
        }

        const zone = clinic.timezone;
        const serviceDur = service.durationMinutes;
        const nowUtc = DateTime.utc();
        const slots: Slot[] = [];

        for (const pract of practitionerRows) {
            const busy = busyByPract.get(pract.id) ?? [];
            let cursor = DateTime.fromJSDate(q.fromUtc, { zone }).startOf('day');
            const end = DateTime.fromJSDate(q.toUtc, { zone });

            while (cursor < end) {
                const dow = cursor.weekday - 1;
                const windows = hoursByDay.get(dow) ?? [];

                for (const w of windows) {
                    const [oH, oM] = w.opensAt.split(':').map(Number);
                    const [cH, cM] = w.closesAt.split(':').map(Number);

                    let slotStart = cursor.set({ hour: oH, minute: oM, second: 0, millisecond: 0 });
                    const windowClose = cursor.set({ hour: cH, minute: cM, second: 0, millisecond: 0 });

                    while (slotStart.plus({ minutes: serviceDur }) <= windowClose) {
                        const slotEnd = slotStart.plus({ minutes: serviceDur });
                        const slotInterval = Interval.fromDateTimes(slotStart, slotEnd);
                        const isFuture = slotStart.toUTC() > nowUtc;
                        const overlapsBusy = busy.some((b) => b.overlaps(slotInterval));

                        if (isFuture && !overlapsBusy) {
                            slots.push({
                                startsAt: slotStart.toUTC().toJSDate(),
                                endsAt: slotEnd.toUTC().toJSDate(),
                                practitionerId: pract.id,
                                practitionerName: pract.name,
                            });
                        }
                        slotStart = slotStart.plus({ minutes: step });
                    }
                }
                cursor = cursor.plus({ days: 1 });
            }
        }

        slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
        return slots;
    }

    async book(input: {
        clinicId: string;
        practitionerId: string;
        patientId: string;
        serviceId: string;
        startsAtUtc: Date;
    }): Promise<Appointment> {
        const service = await this.services.findOneBy({ id: input.serviceId });
        if (!service) throw new NotFoundException('Service not found');

        const startsAt = input.startsAtUtc;
        const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);

        try {
            const appt = this.appointments.create({
                clinic: { id: input.clinicId } as any,
                practitioner: { id: input.practitionerId } as any,
                patient: { id: input.patientId } as any,
                service: { id: input.serviceId } as any,
                startsAt,
                endsAt,
                status: 'booked',
                depositStatus: 'none',
            });
            const saved = await this.appointments.save(appt);
            const full = await this.appointments.findOne({
                where: { id: saved.id },
                relations: { patient: true, practitioner: true, service: true, clinic: true },
            });
            if (full) this.notifications?.onBook(full);
            return saved;
        } catch (err: any) {
            if (err?.code === '23P01' || /no_overlapping_appointments/.test(err?.message ?? '')) {
                throw new ConflictException('Slot is no longer available');
            }
            throw err;
        }
    }

    async cancel(appointmentId: string): Promise<Appointment> {
        const appt = await this.appointments.findOne({
            where: { id: appointmentId },
            relations: { patient: true, practitioner: true, service: true, clinic: true },
        });
        if (!appt) throw new NotFoundException('Appointment not found');
        if (appt.status === 'cancelled') return appt;
        appt.status = 'cancelled';
        const saved = await this.appointments.save(appt);
        this.notifications?.onCancel(appt);
        return saved;
    }

    async reschedule(appointmentId: string, newStartUtc: Date): Promise<Appointment> {
        const appt = await this.appointments.findOne({
            where: { id: appointmentId },
            relations: { service: true, patient: true, practitioner: true, clinic: true },
        });
        if (!appt) throw new NotFoundException('Appointment not found');
        if (appt.status !== 'booked') {
            throw new ConflictException('Only booked appointments can be rescheduled');
        }

        const oldStart = appt.startsAt;
        appt.startsAt = newStartUtc;
        appt.endsAt = new Date(newStartUtc.getTime() + appt.service.durationMinutes * 60_000);

        try {
            const saved = await this.appointments.save(appt);
            this.notifications?.onReschedule(appt, oldStart);
            return saved;
        } catch (err: any) {
            if (err?.code === '23P01' || /no_overlapping_appointments/.test(err?.message ?? '')) {
                throw new ConflictException('Slot is no longer available');
            }
            throw err;
        }
    }
}
