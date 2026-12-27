# Item 13 — Deposit hold / 15-minute release (plan, not built)

The booking UI previously promised "unpaid bookings are released after 15 minutes." Nothing in the backend enforced that. The line is now removed from the UI; here's what it would take to build it properly.

## What's there today

`BookingService.book()` creates the appointment immediately with
`status: 'booked'` and `depositStatus: 'none'`. The slot is exclusively
held forever, even if the patient never pays.

## What "15-minute release" means

When a clinic has `depositCents > 0`, a booking should hold its slot only
until the deposit is paid, with a 15-minute grace. If the webhook from
Stripe hasn't flipped `depositStatus` to `'paid'` within 15 minutes of
booking, the slot must free up.

## What it needs

1. **A "pending" status.** Add `depositStatus = 'pending'` (or re-use
   `status = 'pending_deposit'`) for appointments that still need their
   deposit. Availability queries continue to treat them as busy — so no
   double-booking — but a sweeper can expire them.

2. **Explicit holdExpiresAt column.** `appointments.hold_expires_at
   timestamptz null`. Set to `now() + interval '15 minutes'` only when
   a deposit is required. Nullable so no-deposit bookings never expire.

3. **Sweeper.** A scheduled job (Vercel Cron, Neon pgbouncer-safe query,
   or a tiny Nest `@Cron`) that runs every minute:
   ```sql
   UPDATE appointments
   SET status = 'cancelled', cancel_reason = 'deposit_timeout'
   WHERE status = 'pending_deposit'
     AND deposit_status <> 'paid'
     AND hold_expires_at < now();
   ```
   On Vercel: a Cron endpoint at `/payments/sweep-holds`, protected by
   a shared secret header, invoked via `vercel.json`.

4. **Stripe webhook.** When `payment_intent.succeeded` fires,
   `markPaid` must also set `status = 'booked'` and clear
   `hold_expires_at`. Today it only touches `depositStatus`.

5. **Race condition between sweep and webhook.** If Stripe captures
   at 14:59 and the sweep runs at 15:00:00.5, we mustn't cancel a paid
   booking. Easiest fix: the sweep only touches rows where
   `deposit_status <> 'paid'`; the webhook writes `paid` first, then
   the sweep is a no-op.

6. **Patient-visible behaviour.** The payment form now needs a real
   countdown and a clear state when the hold has expired ("This slot's
   hold has expired — please pick another time"). Today the UI
   silently polls `payments/status/:id` forever.

7. **Dashboard view.** Expired-hold rows should not clutter
   "Upcoming appointments." Filter them out in `ClinicsController.summary`
   and `BookingService.listAppointments`.

## Rough effort

Half a day: schema migration, sweep endpoint, webhook update, two unit
tests (sweep deletes expired, keeps paid), and the UI countdown.

Flag for item 10: this schema change should land as a migration, not
`synchronize: true`, because `hold_expires_at` on existing rows needs a
default value (`null`).
