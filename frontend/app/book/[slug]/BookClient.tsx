'use client';

import { useMemo, useState } from 'react';
import { Clinic, formatPrice, Practitioner, PUBLIC_API_URL, Service, Slot } from '../../lib/api';
import DepositStep from './DepositStep';

type Info = { clinic: Clinic; services: Service[]; practitioners: Practitioner[] };

type MergedSlot = {
  startsAt: string;
  endsAt: string;
  practitionerIds: string[];
  practitionerNames: string[];
};

function dayKey(iso: string, tz: string) {
  return new Date(iso).toLocaleDateString('en-IE', {
    timeZone: tz,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}

function timeLabel(iso: string, tz: string) {
  return new Date(iso).toLocaleTimeString('en-IE', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mergeByTime(slots: Slot[], practitionerFilter: string | null): MergedSlot[] {
  const filtered = practitionerFilter ? slots.filter((s) => s.practitionerId === practitionerFilter) : slots;
  const by = new Map<string, MergedSlot>();
  for (const s of filtered) {
    const key = s.startsAt as unknown as string;
    const existing = by.get(key);
    if (existing) {
      existing.practitionerIds.push(s.practitionerId);
      existing.practitionerNames.push(s.practitionerName);
    } else {
      by.set(key, {
        startsAt: key,
        endsAt: s.endsAt as unknown as string,
        practitionerIds: [s.practitionerId],
        practitionerNames: [s.practitionerName],
      });
    }
  }
  return Array.from(by.values()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export default function BookClient({ slug, info }: { slug: string; info: Info }) {
  const [step, setStep] = useState<1 | 2 | 3 | 'deposit' | 4>(1);
  const [depositAmount, setDepositAmount] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<MergedSlot | null>(null);
  const [practitionerFilter, setPractitionerFilter] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [paymentToken, setPaymentToken] = useState<string | null>(null);
  const [error, setError] = useState('');

  const service = useMemo(
    () => info.services.find((s) => s.id === serviceId) ?? null,
    [serviceId, info.services],
  );

  const merged = useMemo(() => mergeByTime(slots, practitionerFilter), [slots, practitionerFilter]);
  const days = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const m of merged) {
      const d = dayKey(m.startsAt, info.clinic.timezone);
      if (!seen.has(d)) {
        seen.add(d);
        out.push(d);
      }
    }
    return out;
  }, [merged, info.clinic.timezone]);
  const slotsForDay = useMemo(
    () => (selectedDay ? merged.filter((m) => dayKey(m.startsAt, info.clinic.timezone) === selectedDay) : []),
    [merged, selectedDay, info.clinic.timezone],
  );

  async function loadSlots(id: string) {
    setLoading(true);
    setError('');
    try {
      const now = new Date();
      const to = new Date(now);
      to.setDate(to.getDate() + 14);
      const qs = new URLSearchParams({
        serviceId: id,
        from: now.toISOString(),
        to: to.toISOString(),
      });
      const res = await fetch(`${PUBLIC_API_URL}/public/clinics/${slug}/availability?${qs}`);
      if (!res.ok) {
        setError("We couldn't load times just now. Please try again in a moment.");
        setSlots([]);
        return;
      }
      const list: Slot[] = await res.json();
      setSlots(list);
      setSelectedDay(null);
      setSelectedSlot(null);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
      setSlots([]);
    } finally {
      setLoading(false);
    }
  }

  async function pickService(id: string) {
    setServiceId(id);
    await loadSlots(id);
    setStep(2);
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !selectedSlot) return;
    setLoading(true);
    setError('');
    try {
      // Pick the first practitioner available for the chosen slot.
      const practitionerId = selectedSlot.practitionerIds[0];
      const res = await fetch(`${PUBLIC_API_URL}/public/clinics/${slug}/book`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          serviceId,
          practitionerId,
          startsAtUtc: selectedSlot.startsAt,
          name,
          phone,
          email: email || undefined,
        }),
      });
      if (res.status === 409) {
        setError('That time was just taken. Please pick another.');
        setStep(2);
        setSelectedSlot(null);
        if (serviceId) await loadSlots(serviceId);
        return;
      }
      if (!res.ok) {
        setError("We couldn't complete the booking. Please try again.");
        return;
      }
      const data = await res.json();
      setBookingId(data.appointmentId);
      setPaymentToken(data.paymentToken ?? null);
      if (data.depositCents > 0) {
        setDepositAmount(data.depositCents);
        setStep('deposit');
      } else {
        setStep(4);
      }
    } catch {
      setError("We couldn't reach the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-xl p-4 sm:p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">{info.clinic.name}</h1>
        <p className="text-sm text-neutral-500">Book an appointment online.</p>
      </header>

      <Steps current={step === 'deposit' ? 3 : step} />

      {step === 1 && (
        <section className="mt-6 space-y-2">
          <h2 className="text-lg font-semibold">Choose a service</h2>
          {info.services.map((s) => (
            <button
              key={s.id}
              onClick={() => pickService(s.id)}
              className="flex w-full items-center justify-between rounded border border-neutral-200 px-4 py-3 text-left hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
            >
              <span>
                <span className="font-medium">{s.name}</span>
                <span className="ml-2 text-xs text-neutral-500">{s.durationMinutes} min</span>
              </span>
              <span className="text-sm text-neutral-600 dark:text-neutral-400">{formatPrice(s.priceCents)}</span>
            </button>
          ))}
        </section>
      )}

      {step === 2 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Pick a day</h2>
          <p className="text-sm text-neutral-500">Times shown in {info.clinic.timezone}.</p>

          {info.practitioners.length > 1 && (
            <label className="mt-3 flex items-center gap-2 text-sm">
              <span className="text-neutral-600 dark:text-neutral-400">With</span>
              <select
                value={practitionerFilter ?? ''}
                onChange={(e) => {
                  setPractitionerFilter(e.target.value || null);
                  setSelectedDay(null);
                }}
                className="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700 dark:bg-neutral-800"
              >
                <option value="">Any practitioner</option>
                {info.practitioners.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
          )}

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          {loading && <p className="mt-4 text-sm text-neutral-500">Loading…</p>}

          {!loading && days.length === 0 && (
            <p className="mt-4 text-sm text-neutral-500">No times available in the next two weeks.</p>
          )}

          {!loading && days.length > 0 && !selectedDay && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {days.map((d) => (
                <button
                  key={d}
                  onClick={() => setSelectedDay(d)}
                  className="rounded border border-neutral-200 p-3 text-left text-sm hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
                >
                  {d}
                </button>
              ))}
            </div>
          )}

          {!loading && selectedDay && (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium">{selectedDay}</span>
                <button onClick={() => setSelectedDay(null)} className="text-blue-600 hover:underline">← Change day</button>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slotsForDay.map((s) => (
                  <button
                    key={s.startsAt}
                    onClick={() => {
                      setSelectedSlot(s);
                      setStep(3);
                    }}
                    className="rounded border border-neutral-200 p-2 text-sm hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
                  >
                    <div>{timeLabel(s.startsAt, info.clinic.timezone)}</div>
                    {!practitionerFilter && s.practitionerNames.length > 1 && (
                      <div className="text-[10px] text-neutral-500">{s.practitionerNames.length} available</div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button onClick={() => setStep(1)} className="mt-6 text-sm text-blue-600 hover:underline">← Change service</button>
        </section>
      )}

      {step === 3 && selectedSlot && service && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Your details</h2>
          <p className="mt-1 text-sm text-neutral-500">
            {service.name} · {new Date(selectedSlot.startsAt).toLocaleString('en-IE', { timeZone: info.clinic.timezone })}
            {selectedSlot.practitionerNames.length === 1 && ` · ${selectedSlot.practitionerNames[0]}`}
          </p>
          <form onSubmit={confirm} className="mt-4 space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Full name</span>
              <input className="w-full rounded border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800" value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Phone</span>
              <input className="w-full rounded border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="+353 ..." />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Email (optional)</span>
              <input className="w-full rounded border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800" value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setStep(2)} className="text-sm text-blue-600 hover:underline">← Change time</button>
              <button type="submit" disabled={loading} className="ml-auto rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                {loading ? 'Booking…' : 'Confirm booking'}
              </button>
            </div>
          </form>
        </section>
      )}

      {step === 'deposit' && bookingId && paymentToken && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Pay deposit</h2>
          <DepositStep
            appointmentId={bookingId}
            paymentToken={paymentToken}
            amountCents={depositAmount}
            onPaid={() => setStep(4)}
          />
        </section>
      )}

      {step === 4 && bookingId && (
        <section className="mt-6 rounded-lg border border-green-200 bg-green-50 p-6 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-200">
          <h2 className="text-lg font-semibold">You're booked.</h2>
          <p className="mt-2 text-sm">We'll see you soon, {name.split(' ')[0]}. Reference: <code>{bookingId}</code>.</p>
        </section>
      )}
    </div>
  );
}

function Steps({ current }: { current: number }) {
  const labels = ['Service', 'Time', 'Details', 'Done'];
  return (
    <ol className="flex items-center gap-1.5 text-[11px] sm:gap-2 sm:text-xs">
      {labels.map((l, i) => {
        const step = i + 1;
        return (
          <li key={l} className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <span
              className={
                'flex h-5 w-5 flex-none items-center justify-center rounded-full border text-[10px] sm:h-6 sm:w-6 sm:text-xs ' +
                (step <= current
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-neutral-300 text-neutral-500 dark:border-neutral-700')
              }
            >
              {step}
            </span>
            <span className={`truncate ${step <= current ? 'font-medium' : 'text-neutral-500'}`}>{l}</span>
            {step < labels.length && <span className="mx-0.5 text-neutral-300 sm:mx-1 dark:text-neutral-700">—</span>}
          </li>
        );
      })}
    </ol>
  );
}
