import { BookingService } from './booking.service';

function makeRepo<T>(rows: T[] = []): any {
    return {
        findOneBy: jest.fn(async (where: any) => rows.find((r: any) => r.id === where.id) ?? null),
        findOne: jest.fn(async (opts: any) => {
            const id = opts?.where?.id;
            return rows.find((r: any) => r.id === id) ?? null;
        }),
        find: jest.fn(async (opts?: any) => {
            if (!opts?.where) return rows;
            return rows.filter((r: any) => {
                for (const [k, v] of Object.entries(opts.where)) {
                    if (typeof v === 'object' && v && 'id' in (v as any)) {
                        const id = (v as any).id;
                        if (typeof id !== 'string') continue;
                        if ((r as any)[k]?.id !== id) return false;
                    } else if (typeof v !== 'object') {
                        if ((r as any)[k] !== v) return false;
                    }
                }
                return true;
            });
        }),
        save: jest.fn(async (row: any) => row),
        create: jest.fn((row: any) => row),
    };
}

const CLINIC_ID = 'clinic-1';
const PRACTITIONER_ID = 'pract-1';
const PRACTITIONER_ID_2 = 'pract-2';
const SERVICE_ID = 'svc-1';

const clinic = { id: CLINIC_ID, timezone: 'Europe/Dublin', name: 'Test Clinic' };
const service = { id: SERVICE_ID, durationMinutes: 30, name: 'Check-up' };

const hoursRows = [
    { id: 'h1', clinic: { id: CLINIC_ID }, dayOfWeek: 0, opensAt: '09:00', closesAt: '12:00' },
    { id: 'h2', clinic: { id: CLINIC_ID }, dayOfWeek: 1, opensAt: '09:00', closesAt: '12:00' },
];

const practitioners = [
    { id: PRACTITIONER_ID, name: 'Dr Alpha', clinic: { id: CLINIC_ID } },
    { id: PRACTITIONER_ID_2, name: 'Dr Beta', clinic: { id: CLINIC_ID } },
];

function makeService(busyAppts: any[] = [], opts: { practitionerCount?: 1 | 2 } = {}) {
    const count = opts.practitionerCount ?? 1;
    const practitionerRows = practitioners.slice(0, count);
    return new BookingService(
        makeRepo([clinic]),
        makeRepo(hoursRows),
        makeRepo([service]),
        makeRepo(busyAppts),
        makeRepo(practitionerRows),
        { onBook: jest.fn(), onCancel: jest.fn(), onReschedule: jest.fn() } as any,
    );
}

describe('BookingService.getAvailableSlots', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2027-01-03T00:00:00Z'));
    });
    afterEach(() => jest.useRealTimers());

    it('generates slots only on days with opening hours (weekday mapping)', async () => {
        const svc = makeService();
        const slots = await svc.getAvailableSlots({
            clinicId: CLINIC_ID,
            practitionerId: PRACTITIONER_ID,
            serviceId: SERVICE_ID,
            fromUtc: new Date('2027-01-04T00:00:00Z'),
            toUtc: new Date('2027-01-07T00:00:00Z'),
        });
        const days = new Set(slots.map((s) => s.startsAt.toISOString().slice(0, 10)));
        expect(days).toContain('2027-01-04');
        expect(days).toContain('2027-01-05');
        expect(days).not.toContain('2027-01-06');
    });

    it('excludes slots that overlap existing booked appointments', async () => {
        const busy = [
            {
                id: 'a1',
                clinic: { id: CLINIC_ID },
                startsAt: new Date('2027-01-04T09:30:00Z'),
                endsAt: new Date('2027-01-04T10:00:00Z'),
                status: 'booked',
                practitioner: { id: PRACTITIONER_ID },
            },
        ];
        const svc = makeService(busy);
        const slots = await svc.getAvailableSlots({
            clinicId: CLINIC_ID,
            practitionerId: PRACTITIONER_ID,
            serviceId: SERVICE_ID,
            fromUtc: new Date('2027-01-04T00:00:00Z'),
            toUtc: new Date('2027-01-05T00:00:00Z'),
        });
        const starts = slots.map((s) => s.startsAt.toISOString());
        expect(starts).toContain('2027-01-04T09:00:00.000Z');
        expect(starts).not.toContain('2027-01-04T09:15:00.000Z');
        expect(starts).not.toContain('2027-01-04T09:30:00.000Z');
        expect(starts).toContain('2027-01-04T10:00:00.000Z');
    });

    it('returns slots for all practitioners when practitionerId is omitted', async () => {
        const svc = makeService([], { practitionerCount: 2 });
        const slots = await svc.getAvailableSlots({
            clinicId: CLINIC_ID,
            serviceId: SERVICE_ID,
            fromUtc: new Date('2027-01-04T00:00:00Z'),
            toUtc: new Date('2027-01-05T00:00:00Z'),
        });
        const ids = new Set(slots.map((s) => s.practitionerId));
        expect(ids).toEqual(new Set([PRACTITIONER_ID, PRACTITIONER_ID_2]));
    });

    it('excludes slots that are already in the past', async () => {
        jest.setSystemTime(new Date('2027-01-04T11:30:00Z'));
        const svc = makeService();
        const slots = await svc.getAvailableSlots({
            clinicId: CLINIC_ID,
            practitionerId: PRACTITIONER_ID,
            serviceId: SERVICE_ID,
            fromUtc: new Date('2027-01-04T00:00:00Z'),
            toUtc: new Date('2027-01-05T00:00:00Z'),
        });
        for (const s of slots) {
            expect(s.startsAt.getTime()).toBeGreaterThan(Date.parse('2027-01-04T11:30:00Z'));
        }
    });
});
