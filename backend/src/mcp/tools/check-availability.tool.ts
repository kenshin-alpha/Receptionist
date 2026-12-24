import type { BookingService } from '../../booking/booking.service';
import {
    checkAvailabilitySchema,
    toolDescriptions,
} from '../../agent/tool-schemas';

export const checkAvailabilityTool = {
    name: 'check_availability',
    description: toolDescriptions.check_availability,
    inputSchema: checkAvailabilitySchema,
};

export interface CheckAvailabilityArgs {
    serviceId: string;
    practitionerId?: string;
    fromUtc: string;
    toUtc: string;
}

export async function runCheckAvailability(
    booking: BookingService,
    clinicId: string,
    args: CheckAvailabilityArgs,
) {
    const slots = await booking.getAvailableSlots({
        clinicId,
        practitionerId: args.practitionerId,
        serviceId: args.serviceId,
        fromUtc: new Date(args.fromUtc),
        toUtc: new Date(args.toUtc),
    });
    return { slots: slots.slice(0, 20) };
}
