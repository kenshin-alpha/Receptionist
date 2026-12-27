import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { Clinic } from '../entities/clinic.entity';
import { ClinicHours } from '../entities/clinic-hours.entity';
import { Practitioner } from '../entities/practitioner.entity';
import { Service } from '../entities/service.entity';
import { Patient } from '../entities/patient.entity';
import { Appointment } from '../entities/appointment.entity';
import { hashPassword } from '../auth/password';

@Injectable()
export class SeederService {
  private readonly logger = new Logger(SeederService.name);

  constructor(private readonly dataSource: DataSource) {}

  async seed() {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
      throw new Error(
        'Refusing to seed in production. Set ALLOW_PROD_SEED=true if you really mean it.',
      );
    }
    const seedPassword = process.env.SEED_PASSWORD;
    if (!seedPassword) {
      throw new Error(
        'SEED_PASSWORD env var is required. Seeding refuses to run without one so the dev login is not a known string.',
      );
    }

    this.logger.log('Seeding database...');

    await this.wipe();
    const clinic = await this.insertClinic(seedPassword);
    await this.insertHours(clinic);
    const practitioners = await this.insertPractitioners(clinic);
    const services = await this.insertServices(clinic);
    const patients = await this.insertPatients(clinic);
    await this.insertAppointments(clinic, practitioners[0], services, patients);

    this.logger.log('Seed complete.');
  }

  /**
   * Idempotent: creates the "demo-clinic" tenant (plus hours, practitioners,
   * services) ONLY if the clinic row doesn't already exist. Never wipes,
   * never truncates. Safe to run against production.
   */
  async upsertDemoClinic() {
    const clinics = this.dataSource.getRepository(Clinic);
    const hours = this.dataSource.getRepository(ClinicHours);
    const practs = this.dataSource.getRepository(Practitioner);
    const services = this.dataSource.getRepository(Service);

    const existing = await clinics.findOne({ where: { slug: 'demo-clinic' } });
    if (existing) {
      this.logger.log('Demo clinic already present; leaving it untouched.');
      return;
    }

    // Demo clinic has no dashboard login — the chat endpoint doesn't need one.
    // Hash a long random value we immediately discard, so even the person
    // running this script cannot log in as the demo tenant. verifyPassword
    // additionally rejects empty passwords, so an empty-string hash would
    // not have worked anyway — but we never store one either.
    const demoRandom = randomBytes(32).toString('hex');
    const demo = await clinics.save(
      clinics.create({
        name: 'Riverside Demo Clinic',
        slug: 'demo-clinic',
        passwordHash: await hashPassword(demoRandom),
        timezone: 'Europe/Dublin',
        depositCents: 0,
      }),
    );

    await hours.save(
      [0, 1, 2, 3, 4].flatMap((d) => [
        hours.create({ clinic: demo, dayOfWeek: d, opensAt: '09:00', closesAt: '13:00' }),
        hours.create({ clinic: demo, dayOfWeek: d, opensAt: '14:00', closesAt: '17:30' }),
      ]),
    );

    await practs.save([
      practs.create({ clinic: demo, name: 'Dr Avery' }),
      practs.create({ clinic: demo, name: 'Dr Patel' }),
    ]);

    await services.save([
      services.create({ clinic: demo, name: 'Consultation', durationMinutes: 30, priceCents: 0 }),
      services.create({ clinic: demo, name: 'Follow-up', durationMinutes: 20, priceCents: 0 }),
    ]);

    this.logger.log('Demo clinic created.');
  }

  // Delete everything in dependency order.
  private async wipe() {
    const em = this.dataSource.manager;
    await em.query('TRUNCATE appointments, patients, services, clinic_hours, practitioners, clinics CASCADE;');
  }

  private async insertClinic(password: string) {
    const repo = this.dataSource.getRepository(Clinic);
    const clinic = repo.create({
      name: 'Grafton Dental',
      slug: 'grafton-dental',
      passwordHash: await hashPassword(password),
      timezone: 'Europe/Dublin',
      depositCents: 2000,
    });
    return repo.save(clinic);
  }

  private async insertHours(clinic: Clinic) {
    const repo = this.dataSource.getRepository(ClinicHours);
    // Mon-Fri 9:00-13:00 and 14:00-17:30, closed weekends.
    const weekdays = [0, 1, 2, 3, 4]; // 0 = Mon .. 6 = Sun
    const rows: Partial<ClinicHours>[] = [];
    for (const d of weekdays) {
      rows.push({ clinic, dayOfWeek: d, opensAt: '09:00', closesAt: '13:00' });
      rows.push({ clinic, dayOfWeek: d, opensAt: '14:00', closesAt: '17:30' });
    }
    await repo.save(rows);
  }

  private async insertPractitioners(clinic: Clinic) {
    const repo = this.dataSource.getRepository(Practitioner);
    return repo.save([
      repo.create({ clinic, name: 'Dr Ní Bhriain' }),
      repo.create({ clinic, name: 'Dr Lynch' }),
    ]);
  }

  private async insertServices(clinic: Clinic) {
    const repo = this.dataSource.getRepository(Service);
    return repo.save([
      repo.create({ clinic, name: 'Check-up',  durationMinutes: 30, priceCents: 5000  }),
      repo.create({ clinic, name: 'Cleaning',  durationMinutes: 45, priceCents: 8000  }),
      repo.create({ clinic, name: 'Filling',   durationMinutes: 60, priceCents: 15000 }),
    ]);
  }

  private async insertPatients(clinic: Clinic) {
    const repo = this.dataSource.getRepository(Patient);
    return repo.save([
      repo.create({ clinic, name: 'Aisling O\'Brien',  phone: '+353871111111', email: 'aisling@example.com' }),
      repo.create({ clinic, name: 'Conor Murphy',     phone: '+353872222222', email: null }),
      repo.create({ clinic, name: 'Niamh Byrne',      phone: '+353873333333', email: 'niamh@example.com' }),
      repo.create({ clinic, name: 'Darragh Kelly',    phone: '+353874444444', email: null }),
      repo.create({ clinic, name: 'Saoirse Kavanagh', phone: '+353875555555', email: 'saoirse@example.com' }),
    ]);
  }

  private async insertAppointments(
    clinic: Clinic,
    practitioner: Practitioner,
    services: Service[],
    patients: Patient[],
  ) {
    const repo = this.dataSource.getRepository(Appointment);

    // Scatter three appointments over the next two weeks, in UTC.
    // Dates are expressed in UTC. Europe/Dublin in October is UTC+1.
    const now = new Date();
    const base = new Date(now);
    base.setUTCHours(9, 0, 0, 0); // 09:00 UTC == 10:00 Dublin
    base.setUTCDate(base.getUTCDate() + 1); // tomorrow

    const makeAppt = (
      offsetDays: number,
      hour: number,
      minute: number,
      service: Service,
      patient: Patient,
    ) => {
      const start = new Date(base);
      start.setUTCDate(base.getUTCDate() + offsetDays);
      start.setUTCHours(hour, minute, 0, 0);
      const end = new Date(start.getTime() + service.durationMinutes * 60_000);
      return repo.create({
        clinic,
        practitioner,
        patient,
        service,
        startsAt: start,
        endsAt: end,
      });
    };

    await repo.save([
      makeAppt(0, 9,  0,  services[0], patients[0]), // tomorrow 09:00 UTC, 30-min Check-up
      makeAppt(2, 13, 0,  services[1], patients[1]), // +3 days 13:00 UTC, 45-min Cleaning
      makeAppt(7, 14, 30, services[2], patients[2]), // +8 days 14:30 UTC, 60-min Filling
    ]);
  }
}