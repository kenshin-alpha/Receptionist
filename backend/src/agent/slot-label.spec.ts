import { formatSlotLabel } from './agent.service';

describe('formatSlotLabel', () => {
    it('labels a Dublin-winter slot with the right weekday', () => {
        // 2026-12-29T09:00 UTC is 09:00 in Dublin (UTC+0 in winter) — a Tuesday.
        const label = formatSlotLabel('2026-12-29T09:00:00Z', 'Europe/Dublin');
        expect(label).toBe('Tuesday 29 December, 09:00');
    });

    it('labels a Dublin-summer slot (UTC+1) with the right local time', () => {
        // 2026-07-02T08:00 UTC is 09:00 in Dublin (UTC+1 in summer) — a Thursday.
        const label = formatSlotLabel('2026-07-02T08:00:00Z', 'Europe/Dublin');
        expect(label).toBe('Thursday 2 July, 09:00');
    });

    it('labels a slot the night before midnight UTC using the local day', () => {
        // 2026-07-02T23:30 UTC is 00:30 next day (Friday 3 July) in Dublin summer.
        const label = formatSlotLabel('2026-07-02T23:30:00Z', 'Europe/Dublin');
        expect(label).toBe('Friday 3 July, 00:30');
    });
});
