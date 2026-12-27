import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { Clinic } from '../entities/clinic.entity';
import { hashPassword } from '../auth/password';

/**
 * Set a clinic's dashboard password by slug.
 *
 * Reads inputs from environment variables ONLY (never argv, so the new
 * password never ends up in shell history), and never prints the password
 * back. Updates exactly one clinic row.
 *
 * Required env vars:
 *   CLINIC_SLUG      — the clinic whose password to change
 *   NEW_PASSWORD     — the new plaintext password (min 8 chars)
 *
 * Plus the usual DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME.
 */
async function run() {
  const logger = new Logger('SetPassword');
  const slug = process.env.CLINIC_SLUG;
  const newPassword = process.env.NEW_PASSWORD;

  if (!slug) {
    logger.error('CLINIC_SLUG env var is required');
    process.exit(2);
  }
  if (!newPassword || newPassword.length < 8) {
    logger.error('NEW_PASSWORD env var is required and must be at least 8 chars');
    process.exit(2);
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const ds = app.get(DataSource);
    const clinics = ds.getRepository(Clinic);
    const existing = await clinics.findOne({ where: { slug } });
    if (!existing) {
      logger.error(`No clinic with slug ${JSON.stringify(slug)}`);
      process.exit(3);
    }
    const hash = await hashPassword(newPassword);
    await clinics.update({ id: existing.id }, { passwordHash: hash });
    // Never log the password itself. Confirm by slug only.
    logger.log(`Updated password for clinic with slug ${slug}`);
  } catch (err) {
    logger.error(err);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void run();
