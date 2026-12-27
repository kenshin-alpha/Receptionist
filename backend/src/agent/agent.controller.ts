import { Body, Controller, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

import { AgentService } from './agent.service';
import { Clinic } from '../entities/clinic.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Patient } from '../entities/patient.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { Conversation } from '../entities/conversation.entity';
import { ConversationsService } from '../conversations/conversations.service';
import { ClinicGuard, ClinicId } from '../auth/clinic.guard';
import { RateLimit, RateLimitGuard } from '../common/rate-limit';

class ChatRequestDto {
    @IsUUID() patientId: string;
    @IsString() @MinLength(1) @MaxLength(4000) message: string;

    @IsOptional()
    @IsUUID()
    conversationId?: string;
}

@UseGuards(ClinicGuard)
@Controller('agent')
export class AgentController {
    constructor(
        private readonly agent: AgentService,
        private readonly convos: ConversationsService,
        @InjectRepository(Clinic) private clinics: Repository<Clinic>,
        @InjectRepository(Practitioner) private practs: Repository<Practitioner>,
        @InjectRepository(Patient) private patients: Repository<Patient>,
        @InjectRepository(Service) private services: Repository<Service>,
        @InjectRepository(Appointment) private appointments: Repository<Appointment>,
        @InjectRepository(Conversation) private conversations: Repository<Conversation>,
    ) {}

    @UseGuards(RateLimitGuard)
    @RateLimit({ name: 'agent-chat', limit: 30, windowSec: 60 })
    @Post('chat')
    async chat(@ClinicId() clinicId: string, @Body() body: ChatRequestDto) {
        const clinic = await this.clinics.findOneBy({ id: clinicId });
        if (!clinic) throw new NotFoundException('Clinic not found');

        const patient = await this.patients.findOne({
            where: { id: body.patientId },
            relations: { clinic: true },
        });
        if (!patient || patient.clinic.id !== clinic.id) {
            throw new NotFoundException('Patient not found');
        }

        if (body.conversationId) {
            const existing = await this.conversations.findOne({
                where: { id: body.conversationId },
                relations: { clinic: true },
            });
            if (!existing || existing.clinic.id !== clinic.id) {
                throw new NotFoundException('Conversation not found');
            }
        }

        const practitioners = await this.practs.find({ where: { clinic: { id: clinic.id } } });
        const services = await this.services.find({ where: { clinic: { id: clinic.id } } });

        const upcomingRows = await this.appointments.find({
            where: {
                clinic: { id: clinic.id },
                patient: { id: patient.id },
                status: 'booked',
                startsAt: MoreThanOrEqual(new Date()),
            },
            relations: { service: true, practitioner: true },
            order: { startsAt: 'ASC' },
        });

        const conversation = await this.convos.getOrCreate({
            clinic,
            patient,
            channel: 'web_chat',
            channelIdentifier: `web:${patient.id}`,
            existingId: body.conversationId,
        });

        const result = await this.agent.handleMessage(
            {
                clinicId: clinic.id,
                patientId: patient.id,
                clinicName: clinic.name,
                clinicTimezone: clinic.timezone,
                practitioners: practitioners.map((p) => ({ id: p.id, name: p.name })),
                services: services.map((s) => ({
                    id: s.id,
                    name: s.name,
                    durationMinutes: s.durationMinutes,
                    priceCents: s.priceCents,
                })),
                upcomingAppointments: upcomingRows.map((a) => ({
                    id: a.id,
                    serviceName: a.service.name,
                    practitionerName: a.practitioner.name,
                    startsAtUtc: a.startsAt.toISOString(),
                })),
            },
            conversation,
            body.message,
        );
        return { conversationId: conversation.id, ...result };
    }
}
