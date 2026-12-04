import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Service } from '../entities/service.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { ClinicHours } from '../entities/clinic-hours.entity';
import { AdminController } from './admin.controller';

@Module({
    imports: [AuthModule, TypeOrmModule.forFeature([Service, Practitioner, ClinicHours])],
    controllers: [AdminController],
})
export class AdminModule {}
