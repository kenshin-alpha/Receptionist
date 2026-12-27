import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Ensures the DB-level overlap-exclusion constraint on appointments exists.
 *
 * This runs once per cold start. On Vercel serverless that's once per new
 * function instance, which was costing us two round trips on every warm-up
 * against Neon's serverless Postgres. We now opt in explicitly via
 * DB_BOOTSTRAP=true (set once, in the environment that owns schema), so
 * normal cold starts don't pay for it.
 */
@Injectable()
export class DbBootstrapService implements OnApplicationBootstrap {
    private readonly logger = new Logger(DbBootstrapService.name);

    constructor(private readonly dataSource: DataSource) {}

    async onApplicationBootstrap() {
        if (process.env.DB_BOOTSTRAP !== 'true') return;

        await this.dataSource.query(`CREATE EXTENSION IF NOT EXISTS btree_gist;`);

        const [existing] = await this.dataSource.query(
            `SELECT 1 FROM pg_constraint WHERE conname = 'no_overlapping_appointments';`,
        );

        if (!existing) {
            await this.dataSource.query(`
                ALTER TABLE appointments
                ADD CONSTRAINT no_overlapping_appointments EXCLUDE USING gist (
                    practitioner_id WITH =,
                    tstzrange(starts_at, ends_at, '[)') WITH &&
                ) WHERE (status = 'booked');
            `);
            this.logger.log('Added exclusion constraint no_overlapping_appointments');
        } else {
            this.logger.log('Exclusion constraint already present');
        }
    }
}
