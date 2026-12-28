import {
    BadRequestException,
    Body,
    Controller,
    Get,
    NotFoundException,
    Param,
    Post,
    Query,
    Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsDateString, IsString, IsUUID, Matches, IsOptional } from 'class-validator';

import { Clinic } from '../entities/clinic.entity';
import { Patient } from '../entities/patient.entity';
import { Service } from '../entities/service.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { BookingService } from '../booking/booking.service';
import { makePaymentToken } from '../payments/payment-token';
import { RateLimit, RateLimitGuard } from '../common/rate-limit';
import { UseGuards } from '@nestjs/common';

class PublicBookDto {
    @IsUUID() serviceId: string;
    @IsUUID() practitionerId: string;
    @IsDateString() startsAtUtc: string;
    @IsString() name: string;
    @Matches(/^\+?[0-9 ]{7,20}$/) phone: string;
    @IsOptional() @IsString() email?: string;
}

@Controller('public/clinics/:slug')
export class PatientController {
    constructor(
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
        @InjectRepository(Patient) private readonly patients: Repository<Patient>,
        @InjectRepository(Service) private readonly services: Repository<Service>,
        @InjectRepository(Practitioner) private readonly practs: Repository<Practitioner>,
        private readonly booking: BookingService,
        private readonly config: ConfigService,
    ) {}

    @Get()
    async info(@Param('slug') slug: string, @Res({ passthrough: true }) res: Response) {
        const clinic = await this.clinics.findOne({ where: { slug } });
        if (!clinic) {
            // Never cache 404s — a newly created clinic must become visible
            // the moment it's inserted, not an hour later.
            res.setHeader('Cache-Control', 'no-store');
            throw new NotFoundException();
        }
        const [services, practitioners] = await Promise.all([
            this.services.find({ where: { clinic: { id: clinic.id } }, order: { name: 'ASC' } }),
            this.practs.find({ where: { clinic: { id: clinic.id } }, order: { name: 'ASC' } }),
        ]);
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        return {
            clinic: { id: clinic.id, slug: clinic.slug, name: clinic.name, timezone: clinic.timezone },
            services,
            practitioners,
        };
    }

    @Get('availability')
    async availability(
        @Param('slug') slug: string,
        @Query('serviceId') serviceId: string,
        @Query('from') from: string,
        @Query('to') to: string,
    ) {
        if (!serviceId || !from || !to) throw new BadRequestException('Missing query params');
        const clinic = await this.clinics.findOne({ where: { slug } });
        if (!clinic) throw new NotFoundException();
        await this.assertServiceInClinic(serviceId, clinic.id);
        return this.booking.getAvailableSlots({
            clinicId: clinic.id,
            serviceId,
            fromUtc: new Date(from),
            toUtc: new Date(to),
        });
    }

    @UseGuards(RateLimitGuard)
    @RateLimit({ name: 'public-book', limit: 10, windowSec: 600 })
    @Post('book')
    async book(@Param('slug') slug: string, @Body() body: PublicBookDto) {
        const clinic = await this.clinics.findOne({ where: { slug } });
        if (!clinic) throw new NotFoundException();

        await Promise.all([
            this.assertServiceInClinic(body.serviceId, clinic.id),
            this.assertPractitionerInClinic(body.practitionerId, clinic.id),
        ]);

        let patient = await this.patients.findOne({
            where: { clinic: { id: clinic.id }, phone: body.phone },
        });
        if (!patient) {
            patient = await this.patients.save(
                this.patients.create({
                    clinic: { id: clinic.id } as any,
                    name: body.name,
                    phone: body.phone,
                    email: body.email ?? null,
                }),
            );
        }

        const appt = await this.booking.book({
            clinicId: clinic.id,
            practitionerId: body.practitionerId,
            patientId: patient.id,
            serviceId: body.serviceId,
            startsAtUtc: new Date(body.startsAtUtc),
        });

        const paymentToken =
            clinic.depositCents > 0
                ? makePaymentToken(appt.id, this.config.getOrThrow('SESSION_SECRET'))
                : undefined;

        return {
            appointmentId: appt.id,
            startsAt: appt.startsAt,
            endsAt: appt.endsAt,
            patient: { id: patient.id, name: patient.name },
            depositCents: clinic.depositCents,
            paymentToken,
        };
    }

    private async assertServiceInClinic(id: string, clinicId: string) {
        const row = await this.services.findOne({ where: { id }, relations: { clinic: true } });
        if (!row || row.clinic.id !== clinicId) throw new NotFoundException('Service not found');
    }

    private async assertPractitionerInClinic(id: string, clinicId: string) {
        const row = await this.practs.findOne({ where: { id }, relations: { clinic: true } });
        if (!row || row.clinic.id !== clinicId) throw new NotFoundException('Practitioner not found');
    }
}
