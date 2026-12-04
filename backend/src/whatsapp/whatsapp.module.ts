import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentModule } from '../agent/agent.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { Clinic } from '../entities/clinic.entity';
import { Patient } from '../entities/patient.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { WhatsappController } from './whatsapp.controller';

@Module({
    imports: [
        AgentModule,
        ConversationsModule,
        TypeOrmModule.forFeature([Clinic, Patient, Practitioner, Service, Appointment]),
    ],
    controllers: [WhatsappController],
})
export class WhatsappModule {}
