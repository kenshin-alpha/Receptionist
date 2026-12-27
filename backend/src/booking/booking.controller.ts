import {
    BadRequestException,
    Body,
    Controller,
    Get,
    NotFoundException,
    Param,
    ParseUUIDPipe,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BookingService } from './booking.service';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { BookAppointmentDto } from './dto/book-appointment.dto';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto';
import { ClinicGuard, ClinicId } from '../auth/clinic.guard';
import { Appointment } from '../entities/appointment.entity';
import { Patient } from '../entities/patient.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';

@UseGuards(ClinicGuard)
@Controller('booking')
export class BookingController {
    constructor(
        private readonly booking: BookingService,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
        @InjectRepository(Patient) private readonly patients: Repository<Patient>,
        @InjectRepository(Practitioner) private readonly practitioners: Repository<Practitioner>,
        @InjectRepository(Service) private readonly services: Repository<Service>,
    ) {}

    @Get('availability')
    async availability(@ClinicId() clinicId: string, @Query() q: AvailabilityQueryDto) {
        if (!q.serviceId || !q.from || !q.to) {
            throw new BadRequestException('Missing query parameters');
        }
        await this.assertServiceInClinic(q.serviceId, clinicId);
        if (q.practitionerId) await this.assertPractitionerInClinic(q.practitionerId, clinicId);

        return this.booking.getAvailableSlots({
            clinicId,
            practitionerId: q.practitionerId,
            serviceId: q.serviceId,
            fromUtc: new Date(q.from),
            toUtc: new Date(q.to),
        });
    }

    @Post('appointments')
    async book(@ClinicId() clinicId: string, @Body() body: BookAppointmentDto) {
        await Promise.all([
            this.assertServiceInClinic(body.serviceId, clinicId),
            this.assertPractitionerInClinic(body.practitionerId, clinicId),
            this.assertPatientInClinic(body.patientId, clinicId),
        ]);

        return this.booking.book({
            clinicId,
            practitionerId: body.practitionerId,
            serviceId: body.serviceId,
            patientId: body.patientId,
            startsAtUtc: new Date(body.startsAt),
        });
    }

    @Patch('appointments/:id/cancel')
    async cancel(@ClinicId() clinicId: string, @Param('id', new ParseUUIDPipe()) id: string) {
        await this.assertAppointmentInClinic(id, clinicId);
        return this.booking.cancel(id);
    }

    @Patch('appointments/:id/reschedule')
    async reschedule(
        @ClinicId() clinicId: string,
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body() body: RescheduleAppointmentDto,
    ) {
        await this.assertAppointmentInClinic(id, clinicId);
        return this.booking.reschedule(id, new Date(body.startsAt));
    }

    private async assertAppointmentInClinic(id: string, clinicId: string) {
        const row = await this.appointments.findOne({
            where: { id },
            relations: { clinic: true },
        });
        if (!row || row.clinic.id !== clinicId) throw new NotFoundException('Appointment not found');
    }

    private async assertServiceInClinic(id: string, clinicId: string) {
        const row = await this.services.findOne({
            where: { id },
            relations: { clinic: true },
        });
        if (!row || row.clinic.id !== clinicId) throw new NotFoundException('Service not found');
    }

    private async assertPractitionerInClinic(id: string, clinicId: string) {
        const row = await this.practitioners.findOne({
            where: { id },
            relations: { clinic: true },
        });
        if (!row || row.clinic.id !== clinicId) throw new NotFoundException('Practitioner not found');
    }

    private async assertPatientInClinic(id: string, clinicId: string) {
        const row = await this.patients.findOne({
            where: { id },
            relations: { clinic: true },
        });
        if (!row || row.clinic.id !== clinicId) throw new NotFoundException('Patient not found');
    }
}
