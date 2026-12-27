import { Body, Controller, Header, Post, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';

import { AgentService } from '../agent/agent.service';
import { ConversationsService } from '../conversations/conversations.service';
import { Clinic } from '../entities/clinic.entity';
import { Patient } from '../entities/patient.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { TwilioSignatureGuard } from './twilio-signature.guard';

function twiml(body: string): string {
    const escaped = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escaped}</Message></Response>`;
}

@Controller('whatsapp')
export class WhatsappController {
    constructor(
        private readonly agent: AgentService,
        private readonly convos: ConversationsService,
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
        @InjectRepository(Patient) private readonly patients: Repository<Patient>,
        @InjectRepository(Practitioner) private readonly practs: Repository<Practitioner>,
        @InjectRepository(Service) private readonly services: Repository<Service>,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
    ) {}

    @UseGuards(TwilioSignatureGuard)
    @Post('webhook')
    @Header('Content-Type', 'text/xml')
    async webhook(@Body() body: any): Promise<string> {
        const from = String(body?.From ?? '').replace(/^whatsapp:/, '');
        const text = String(body?.Body ?? '').trim();
        if (!from || !text) return twiml('Sorry, I did not catch that. Could you repeat?');

        const clinic = (await this.clinics.find({ order: { createdAt: 'ASC' }, take: 1 }))[0];
        if (!clinic) return twiml('No clinic is configured yet.');

        let patient = await this.patients.findOne({
            where: { clinic: { id: clinic.id }, phone: from },
        });
        if (!patient) {
            patient = await this.patients.save(
                this.patients.create({
                    clinic: { id: clinic.id } as any,
                    name: 'WhatsApp patient',
                    phone: from,
                    email: null,
                }),
            );
        }

        const [practitioners, services, upcoming] = await Promise.all([
            this.practs.find({ where: { clinic: { id: clinic.id } } }),
            this.services.find({ where: { clinic: { id: clinic.id } } }),
            this.appointments.find({
                where: {
                    clinic: { id: clinic.id },
                    patient: { id: patient.id },
                    status: 'booked',
                    startsAt: MoreThanOrEqual(new Date()),
                },
                relations: { service: true, practitioner: true },
            }),
        ]);

        const conversation = await this.convos.getOrCreate({
            clinic,
            patient,
            channel: 'whatsapp',
            channelIdentifier: from,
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
                upcomingAppointments: upcoming.map((a) => ({
                    id: a.id,
                    serviceName: a.service.name,
                    practitionerName: a.practitioner.name,
                    startsAtUtc: a.startsAt.toISOString(),
                })),
            },
            conversation,
            text,
        );

        return twiml(result.reply || "I'm here. Could you say that again?");
    }
}
