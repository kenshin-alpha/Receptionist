import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Clinic } from '../entities/clinic.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';
import { Appointment } from '../entities/appointment.entity';
import { Patient } from '../entities/patient.entity';
import { Conversation } from '../entities/conversation.entity';
import { ClinicsController } from './clinics.controller';
import { BookingModule } from '../booking/booking.module';

@Module({
    imports: [
        AuthModule,
        BookingModule,
        TypeOrmModule.forFeature([Clinic, Practitioner, Service, Appointment, Patient, Conversation]),
    ],
    controllers: [ClinicsController],
})
export class ClinicsModule {}
