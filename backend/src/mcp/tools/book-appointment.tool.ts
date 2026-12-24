import type { BookingService } from '../../booking/booking.service';
import {
    bookAppointmentMcpSchema,
    toolDescriptions,
} from '../../agent/tool-schemas';

export const bookAppointmentTool = {
    name: 'book_appointment',
    description: toolDescriptions.book_appointment,
    inputSchema: bookAppointmentMcpSchema,
};

export interface BookAppointmentArgs {
    patientId: string;
    serviceId: string;
    practitionerId: string;
    startsAtUtc: string;
}

export async function runBookAppointment(
    booking: BookingService,
    clinicId: string,
    args: BookAppointmentArgs,
) {
    const appt = await booking.book({
        clinicId,
        patientId: args.patientId,
        serviceId: args.serviceId,
        practitionerId: args.practitionerId,
        startsAtUtc: new Date(args.startsAtUtc),
    });
    return { appointmentId: appt.id, startsAt: appt.startsAt, endsAt: appt.endsAt };
}
