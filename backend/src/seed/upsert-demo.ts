import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from '../app.module';
import { SeederService } from './seeder.service';

/**
 * Idempotent, non-destructive bootstrap of the public `demo-clinic` tenant.
 * Safe to run against production. This never truncates anything.
 *
 * Usage:
 *   NODE_ENV=production \
 *   DB_HOST=... DB_PORT=... DB_USER=... DB_PASSWORD=... DB_NAME=... \
 *   npx ts-node src/seed/upsert-demo.ts
 *
 * Does NOT require (and will refuse) ALLOW_PROD_SEED.
 */
async function run() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const seeder = app.get(SeederService);
  try {
    await seeder.upsertDemoClinic();
  } catch (err) {
    new Logger('UpsertDemo').error(err);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void run();
