import {
    BadRequestException,
    Body,
    Controller,
    NotFoundException,
    Post,
    Req,
    Res,
    UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';

import { AgentService } from '../agent/agent.service';
import { ConversationsService } from '../conversations/conversations.service';
import { Clinic } from '../entities/clinic.entity';
import { Patient } from '../entities/patient.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { parseCookies } from '../auth/session';
import { makeDemoCookie, readDemoCookie, DEMO_COOKIE } from './demo-session';
import { RateLimit, RateLimitGuard, isRateLimitEnabled } from '../common/rate-limit';
import { ServiceUnavailableException } from '@nestjs/common';

const DEMO_SLUG = 'demo-clinic';
const MESSAGE_LIMIT = 20;

class DemoChatDto {
    @IsString() @MinLength(1) @MaxLength(2000) message: string;
}

@Controller('public/demo')
export class DemoController {
    constructor(
        private readonly agent: AgentService,
        private readonly convos: ConversationsService,
        private readonly config: ConfigService,
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
        @InjectRepository(Patient) private readonly patients: Repository<Patient>,
        @InjectRepository(Practitioner) private readonly practs: Repository<Practitioner>,
        @InjectRepository(Service) private readonly services: Repository<Service>,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
    ) {}

    @UseGuards(RateLimitGuard)
    @RateLimit({ name: 'demo-chat', limit: 30, windowSec: 600 })
    @Post('chat')
    async chat(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
        @Body() body: DemoChatDto,
    ) {
        // Public, unauthenticated endpoint that spends real LLM tokens. If
        // rate limiting isn't configured in production we refuse rather than
        // fail open — an open demo endpoint without limits is a cost incident
        // waiting to happen.
        if (process.env.NODE_ENV === 'production' && !isRateLimitEnabled()) {
            throw new ServiceUnavailableException(
                'Demo is temporarily unavailable. Please try again later.',
            );
        }

        const clinic = await this.clinics.findOne({ where: { slug: DEMO_SLUG } });
        if (!clinic) {
            throw new NotFoundException('Demo is not available right now.');
        }

        const secret = this.config.getOrThrow<string>('SESSION_SECRET');
        const cookies = parseCookies(req.headers?.cookie);
        const existing = readDemoCookie(cookies[DEMO_COOKIE], secret);

        let patient: Patient;
        let count: number;

        if (existing && existing.clinicId === clinic.id) {
            const found = await this.patients.findOne({
                where: { id: existing.patientId },
                relations: { clinic: true },
            });
            // Belt and braces: refuse to reuse a patient from any other clinic.
            if (!found || found.clinic.id !== clinic.id) {
                throw new BadRequestException('Demo session is invalid');
            }
            patient = found;
            count = existing.count;
        } else {
            patient = await this.patients.save(
                this.patients.create({
                    clinic: { id: clinic.id } as any,
                    name: 'Demo visitor',
                    phone: `demo:${Math.random().toString(36).slice(2, 10)}`,
                    email: null,
                }),
            );
            count = 0;
        }

        if (count >= MESSAGE_LIMIT) {
            return {
                reply:
                    "You've reached the demo's message limit. The limit resets after 24 hours — or sign up to try it on your own clinic.",
                toolCalls: [],
                remaining: 0,
                limitReached: true,
            };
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
            channel: 'web_chat',
            channelIdentifier: `demo:${patient.id}`,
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
            body.message,
        );

        // Upstream rate-limit (Groq 429) wasn't the patient's fault, so don't
        // burn one of their 20 demo messages on it.
        const nextCount = result.rateLimited ? count : count + 1;
        const isProd = process.env.NODE_ENV === 'production';
        res.cookie(
            DEMO_COOKIE,
            makeDemoCookie({ clinicId: clinic.id, patientId: patient.id, count: nextCount }, secret),
            {
                httpOnly: true,
                sameSite: isProd ? 'none' : 'lax',
                secure: isProd,
                path: '/',
                maxAge: 1000 * 60 * 60 * 24, // 1 day
            },
        );

        return {
            reply: result.reply,
            toolCalls: result.toolCalls,
            remaining: MESSAGE_LIMIT - nextCount,
            limitReached: nextCount >= MESSAGE_LIMIT,
            rateLimited: result.rateLimited ?? false,
        };
    }
}
