import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { BookingService } from '../../booking/booking.service';
import type { Appointment } from '../../entities/appointment.entity';
import {
    cancelAppointmentSchema,
    toolDescriptions,
} from '../../agent/tool-schemas';

export const cancelAppointmentTool = {
    name: 'cancel_appointment',
    description: toolDescriptions.cancel_appointment,
    inputSchema: cancelAppointmentSchema,
};

export interface CancelAppointmentArgs {
    appointmentId: string;
}

export async function runCancelAppointment(
    booking: BookingService,
    appointments: Repository<Appointment>,
    clinicId: string,
    args: CancelAppointmentArgs,
) {
    const row = await appointments.findOne({
        where: { id: args.appointmentId },
        relations: { clinic: true },
    });
    if (!row || row.clinic.id !== clinicId) {
        throw new NotFoundException('Appointment not found');
    }
    const appt = await booking.cancel(args.appointmentId);
    return { appointmentId: appt.id, status: appt.status };
}
