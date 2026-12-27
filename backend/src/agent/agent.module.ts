import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingModule } from '../booking/booking.module';
import { Clinic } from '../entities/clinic.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Patient } from '../entities/patient.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { Conversation } from '../entities/conversation.entity';
import { AgentService } from './agent.service';
import { AgentController } from './agent.controller';
import { ConversationsModule } from '../conversations/conversations.module';

@Module({
    imports: [
        BookingModule,
        ConversationsModule,
        TypeOrmModule.forFeature([Clinic, Practitioner, Patient, Service, Appointment, Conversation]),
    ],
    providers: [AgentService],
    controllers: [AgentController],
    exports: [AgentService],
})
export class AgentModule {}
