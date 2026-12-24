import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { BookingService } from '../../booking/booking.service';
import type { Appointment } from '../../entities/appointment.entity';
import {
    rescheduleAppointmentSchema,
    toolDescriptions,
} from '../../agent/tool-schemas';

export const rescheduleAppointmentTool = {
    name: 'reschedule_appointment',
    description: toolDescriptions.reschedule_appointment,
    inputSchema: rescheduleAppointmentSchema,
};

export interface RescheduleAppointmentArgs {
    appointmentId: string;
    newStartsAtUtc: string;
}

export async function runRescheduleAppointment(
    booking: BookingService,
    appointments: Repository<Appointment>,
    clinicId: string,
    args: RescheduleAppointmentArgs,
) {
    await assertAppointmentInClinic(appointments, args.appointmentId, clinicId);
    const appt = await booking.reschedule(args.appointmentId, new Date(args.newStartsAtUtc));
    return { appointmentId: appt.id, startsAt: appt.startsAt };
}

async function assertAppointmentInClinic(
    appointments: Repository<Appointment>,
    appointmentId: string,
    clinicId: string,
) {
    const row = await appointments.findOne({
        where: { id: appointmentId },
        relations: { clinic: true },
    });
    if (!row || row.clinic.id !== clinicId) {
        throw new NotFoundException('Appointment not found');
    }
}
