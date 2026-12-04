import { Injectable, Logger } from '@nestjs/common';
import { Appointment } from '../entities/appointment.entity';

@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);

    onBook(appt: Appointment) {
        this.logger.log(
            `BOOK ${appt.id} ${appt.patient?.name ?? '?'} ${appt.service?.name ?? '?'} ` +
            `with ${appt.practitioner?.name ?? '?'} at ${appt.startsAt.toISOString()}`,
        );
    }

    onReschedule(appt: Appointment, oldStart: Date) {
        this.logger.log(
            `RESCHEDULE ${appt.id} ${appt.patient?.name ?? '?'} ` +
            `${oldStart.toISOString()} -> ${appt.startsAt.toISOString()}`,
        );
    }

    onCancel(appt: Appointment) {
        this.logger.log(
            `CANCEL ${appt.id} ${appt.patient?.name ?? '?'} ` +
            `was ${appt.startsAt.toISOString()}`,
        );
    }
}
