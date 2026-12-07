import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from '../entities/appointment.entity';
import { Clinic } from '../entities/clinic.entity';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';


@Module({
    imports: [TypeOrmModule.forFeature([Appointment, Clinic])],
    providers: [PaymentsService],
    controllers: [PaymentsController],
    exports: [PaymentsService],
})

export class PaymentsModule {}