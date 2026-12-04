import { Controller, Get, NotFoundException, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';

import { ClinicGuard, ClinicId } from '../auth/clinic.guard';
import { Clinic } from '../entities/clinic.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { Patient } from '../entities/patient.entity';
import { Conversation } from '../entities/conversation.entity';
import { BookingService } from '../booking/booking.service';

@UseGuards(ClinicGuard)
@Controller('clinics')
export class ClinicsController {
    constructor(
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
        @InjectRepository(Practitioner) private readonly practs: Repository<Practitioner>,
        @InjectRepository(Service) private readonly services: Repository<Service>,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
        @InjectRepository(Patient) private readonly patients: Repository<Patient>,
        @InjectRepository(Conversation) private readonly conversations: Repository<Conversation>,
        private readonly booking: BookingService,
    ) {}

    @Get('appointments')
    listAppts(@ClinicId() clinicId: string) {
        return this.booking.listAppointments(clinicId);
    }

    @Get('bootstrap')
    async bootstrap(@ClinicId() clinicId: string) {
        const clinic = await this.clinics.findOneBy({ id: clinicId });
        if (!clinic) throw new NotFoundException();

        const [practitioners, services, patients] = await Promise.all([
            this.practs.find({ where: { clinic: { id: clinicId } }, order: { name: 'ASC' } }),
            this.services.find({ where: { clinic: { id: clinicId } }, order: { name: 'ASC' } }),
            this.patients.find({
                where: { clinic: { id: clinicId } },
                order: { name: 'ASC' },
                take: 50,
            }),
        ]);

        return { clinic, practitioners, services, patients };
    }

    @Get('summary')
    async summary(@ClinicId() clinicId: string) {
        const now = new Date();
        const todayStart = new Date(now);
        todayStart.setHours(0, 0, 0, 0);
        const weekEnd = new Date(todayStart);
        weekEnd.setDate(weekEnd.getDate() + 7);

        const [upcoming, nextUp, totalConversations] = await Promise.all([
            this.appointments.count({
                where: {
                    clinic: { id: clinicId },
                    status: 'booked',
                    startsAt: MoreThanOrEqual(todayStart),
                },
            }),
            this.appointments.find({
                where: {
                    clinic: { id: clinicId },
                    status: 'booked',
                    startsAt: MoreThanOrEqual(now),
                },
                relations: { patient: true, practitioner: true, service: true },
                order: { startsAt: 'ASC' },
                take: 5,
            }),
            this.conversations.count({ where: { clinic: { id: clinicId } } }),
        ]);

        return { upcomingCount: upcoming, nextUp, totalConversations };
    }
}
