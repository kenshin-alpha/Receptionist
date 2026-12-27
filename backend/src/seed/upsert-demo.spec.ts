import { SeederService } from './seeder.service';

/**
 * Pure unit test — no real DB. We verify upsertDemoClinic() is idempotent:
 * - First call: inserts the demo clinic + hours + practitioners + services.
 * - Second call: sees the existing clinic and does nothing (no inserts,
 *   crucially no truncates or deletes).
 */
describe('SeederService.upsertDemoClinic idempotency', () => {
    function makeDs(initialClinic: any = null) {
        const inserted: Record<string, any[]> = {
            Clinic: initialClinic ? [initialClinic] : [],
            ClinicHours: [],
            Practitioner: [],
            Service: [],
        };
        const deletes: string[] = [];

        const getRepository = (entity: any) => {
            const name = entity.name ?? String(entity);
            return {
                findOne: jest.fn(async (opts: any) => {
                    if (name === 'Clinic') {
                        const slug = opts?.where?.slug;
                        return inserted.Clinic.find((c) => c.slug === slug) ?? null;
                    }
                    return null;
                }),
                save: jest.fn(async (rows: any) => {
                    const arr = Array.isArray(rows) ? rows : [rows];
                    for (const r of arr) inserted[name]?.push(r);
                    return Array.isArray(rows) ? arr : arr[0];
                }),
                create: (data: any) => ({ ...data }),
                delete: jest.fn(async () => {
                    deletes.push(name);
                    return { affected: 0 };
                }),
                query: jest.fn(async (sql: string) => {
                    deletes.push(`query:${sql}`);
                    return [];
                }),
            };
        };

        const ds: any = {
            getRepository,
            manager: { query: jest.fn(async (sql: string) => deletes.push(`query:${sql}`)) },
        };
        return { ds, inserted, deletes };
    }

    it('inserts the demo clinic on first run', async () => {
        const { ds, inserted, deletes } = makeDs();
        const seeder = new SeederService(ds);
        await seeder.upsertDemoClinic();
        expect(inserted.Clinic).toHaveLength(1);
        expect(inserted.Clinic[0].slug).toBe('demo-clinic');
        expect(inserted.Practitioner).toHaveLength(2);
        expect(inserted.Service).toHaveLength(2);
        expect(inserted.ClinicHours.length).toBeGreaterThan(0);
        expect(deletes).toEqual([]);
    });

    it('leaves the demo clinic untouched on a second run', async () => {
        const existing = { id: 'c1', slug: 'demo-clinic', name: 'Riverside Demo Clinic' };
        const { ds, inserted, deletes } = makeDs(existing);
        const seeder = new SeederService(ds);
        await seeder.upsertDemoClinic();
        expect(inserted.Clinic).toHaveLength(1);
        expect(inserted.Clinic[0]).toBe(existing);
        expect(inserted.Practitioner).toHaveLength(0);
        expect(inserted.Service).toHaveLength(0);
        expect(inserted.ClinicHours).toHaveLength(0);
        expect(deletes).toEqual([]);
    });
});
