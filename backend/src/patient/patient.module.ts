import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingModule } from '../booking/booking.module';
import { Clinic } from '../entities/clinic.entity';
import { Patient } from '../entities/patient.entity';
import { Service } from '../entities/service.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { PatientController } from './patient.controller';

@Module({
    imports: [BookingModule, TypeOrmModule.forFeature([Clinic, Patient, Service, Practitioner])],
    controllers: [PatientController],
})
export class PatientModule {}
