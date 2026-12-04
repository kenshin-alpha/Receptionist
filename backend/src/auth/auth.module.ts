import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clinic } from '../entities/clinic.entity';
import { AuthController } from './auth.controller';
import { ClinicGuard } from './clinic.guard';

@Module({
    imports: [TypeOrmModule.forFeature([Clinic])],
    controllers: [AuthController],
    providers: [ClinicGuard],
    exports: [ClinicGuard],
})
export class AuthModule {}
