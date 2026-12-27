import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, DataSourceOptions } from 'typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { Clinic } from './entities/clinic.entity';
import { ClinicHours } from './entities/clinic-hours.entity';
import { Practitioner } from './entities/practitioner.entity';
import { Service } from './entities/service.entity';
import { Patient } from './entities/patient.entity';
import { Appointment } from './entities/appointment.entity';
import { SeederService } from './seed/seeder.service';
import { BookingModule } from './booking/booking.module';
import { AgentModule } from './agent/agent.module';
import { Conversation } from './entities/conversation.entity';
import { Message } from './entities/message.entity';
import { AgentAction } from './entities/agent-action.entity';
import { ConversationsModule } from './conversations/conversations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuthModule } from './auth/auth.module';
import { AdminModule } from './admin/admin.module';
import { ClinicsModule } from './clinics/clinics.module';
import { PatientModule } from './patient/patient.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { PaymentsModule } from './payments/payments.module';
import { CommonModule } from './common/common.module';
import { DemoModule } from './demo/demo.module';


@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST'),
        port: configService.get<number>('DB_PORT'),
        username: configService.get<string>('DB_USER'),
        password: configService.get<string>('DB_PASSWORD'),
        database: configService.get<string>('DB_NAME'),
        entities: [Clinic, ClinicHours, Practitioner, Service, Patient, Appointment, Conversation, Message, AgentAction,],
        synchronize: true,
        ssl: configService.get('DB_HOST')?.includes('neon.tech')
          ? { rejectUnauthorized: false }
          : false,
      }),
      // The Appointment entity declares an EXCLUDE … USING gist constraint,
      // and gist on uuid needs the btree_gist extension. We must create the
      // extension BEFORE TypeORM's schema sync tries to add the constraint,
      // otherwise synchronize fails (or, worse, drops it on the next boot).
      dataSourceFactory: async (options?: DataSourceOptions) => {
        if (!options) throw new Error('TypeORM options missing');
        const probe = new DataSource({ ...options, synchronize: false });
        await probe.initialize();
        await probe.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
        await probe.destroy();
        return await new DataSource(options).initialize();
      },
    }),
    BookingModule,
    AgentModule,
    ConversationsModule,
    NotificationsModule,
    AuthModule,
    AdminModule,
    ClinicsModule,
    PatientModule,
    WhatsappModule,
    PaymentsModule,
    DemoModule,
  ],
  controllers: [AppController],
  providers: [AppService, SeederService],
})
export class AppModule {}
