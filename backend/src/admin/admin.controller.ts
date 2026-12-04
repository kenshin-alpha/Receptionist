import {
    Body,
    Controller,
    Delete,
    Get,
    NotFoundException,
    Param,
    ParseUUIDPipe,
    Patch,
    Post,
    UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';

import { ClinicGuard, ClinicId } from '../auth/clinic.guard';
import { Service } from '../entities/service.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { ClinicHours } from '../entities/clinic-hours.entity';

class ServiceDto {
    @IsString() name: string;
    @IsInt() @Min(5) durationMinutes: number;
    @IsInt() @Min(0) priceCents: number;
}

class PractitionerDto {
    @IsString() name: string;
}

class HoursDto {
    @IsInt() @Min(0) dayOfWeek: number;
    @Matches(/^\d{2}:\d{2}(:\d{2})?$/) opensAt: string;
    @Matches(/^\d{2}:\d{2}(:\d{2})?$/) closesAt: string;
}

@UseGuards(ClinicGuard)
@Controller('admin')
export class AdminController {
    constructor(
        @InjectRepository(Service) private readonly services: Repository<Service>,
        @InjectRepository(Practitioner) private readonly practitioners: Repository<Practitioner>,
        @InjectRepository(ClinicHours) private readonly hours: Repository<ClinicHours>,
    ) {}

    @Get('services')
    listServices(@ClinicId() clinicId: string) {
        return this.services.find({ where: { clinic: { id: clinicId } }, order: { name: 'ASC' } });
    }

    @Post('services')
    createService(@ClinicId() clinicId: string, @Body() body: ServiceDto) {
        return this.services.save(this.services.create({ ...body, clinic: { id: clinicId } as any }));
    }

    @Patch('services/:id')
    async updateService(
        @ClinicId() clinicId: string,
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body() body: ServiceDto,
    ) {
        const row = await this.services.findOne({ where: { id, clinic: { id: clinicId } } });
        if (!row) throw new NotFoundException();
        Object.assign(row, body);
        return this.services.save(row);
    }

    @Delete('services/:id')
    async deleteService(@ClinicId() clinicId: string, @Param('id', new ParseUUIDPipe()) id: string) {
        const row = await this.services.findOne({ where: { id, clinic: { id: clinicId } } });
        if (!row) throw new NotFoundException();
        await this.services.remove(row);
        return { ok: true };
    }

    @Get('practitioners')
    listPractitioners(@ClinicId() clinicId: string) {
        return this.practitioners.find({ where: { clinic: { id: clinicId } }, order: { name: 'ASC' } });
    }

    @Post('practitioners')
    createPractitioner(@ClinicId() clinicId: string, @Body() body: PractitionerDto) {
        return this.practitioners.save(
            this.practitioners.create({ ...body, clinic: { id: clinicId } as any }),
        );
    }

    @Patch('practitioners/:id')
    async updatePractitioner(
        @ClinicId() clinicId: string,
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body() body: PractitionerDto,
    ) {
        const row = await this.practitioners.findOne({ where: { id, clinic: { id: clinicId } } });
        if (!row) throw new NotFoundException();
        Object.assign(row, body);
        return this.practitioners.save(row);
    }

    @Delete('practitioners/:id')
    async deletePractitioner(
        @ClinicId() clinicId: string,
        @Param('id', new ParseUUIDPipe()) id: string,
    ) {
        const row = await this.practitioners.findOne({ where: { id, clinic: { id: clinicId } } });
        if (!row) throw new NotFoundException();
        await this.practitioners.remove(row);
        return { ok: true };
    }

    @Get('hours')
    listHours(@ClinicId() clinicId: string) {
        return this.hours.find({
            where: { clinic: { id: clinicId } },
            order: { dayOfWeek: 'ASC', opensAt: 'ASC' },
        });
    }

    @Post('hours')
    createHours(@ClinicId() clinicId: string, @Body() body: HoursDto) {
        return this.hours.save(this.hours.create({ ...body, clinic: { id: clinicId } as any }));
    }

    @Delete('hours/:id')
    async deleteHours(@ClinicId() clinicId: string, @Param('id', new ParseUUIDPipe()) id: string) {
        const row = await this.hours.findOne({ where: { id, clinic: { id: clinicId } } });
        if (!row) throw new NotFoundException();
        await this.hours.remove(row);
        return { ok: true };
    }
}
