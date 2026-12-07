'use client';

import { useMemo, useState } from 'react';
import { Clinic, formatPrice, Practitioner, PUBLIC_API_URL, Service, Slot } from '../../lib/api';
import DepositStep from './DepositStep';

type Info = { clinic: Clinic; services: Service[]; practitioners: Practitioner[] };

export default function BookClient({ slug, info }: { slug: string; info: Info }) {
  const [step, setStep] = useState<1 | 2 | 3 | 'deposit' | 4>(1);
  const [depositAmount, setDepositAmount] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const service = useMemo(
    () => info.services.find((s) => s.id === serviceId) ?? null,
    [serviceId, info.services],
  );

  async function pickService(id: string) {
    setServiceId(id);
    setLoading(true);
    setError('');
    try {
      const now = new Date();
      const to = new Date(now);
      to.setDate(to.getDate() + 14);
      const url = new URL(`${PUBLIC_API_URL}/public/clinics/${slug}/availability`);
      url.searchParams.set('serviceId', id);
      url.searchParams.set('from', now.toISOString());
      url.searchParams.set('to', to.toISOString());
      const res = await fetch(url.toString());
      const list: Slot[] = await res.json();
      setSlots(list.slice(0, 30));
      setStep(2);
    } finally {
      setLoading(false);
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !slot) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${PUBLIC_API_URL}/public/clinics/${slug}/book`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          serviceId,
          practitionerId: slot.practitionerId,
          startsAtUtc: slot.startsAt,
          name,
          phone,
          email: email || undefined,
        }),
      });
      if (!res.ok) {
        setError('That slot was taken — please pick another.');
        setStep(2);
        return;
      }
      const data = await res.json();
      setBookingId(data.appointmentId);
      if(data.depositCents > 0) {
        setDepositAmount(data.depositCents);
        setStep('deposit');
      } else {
        setStep(4);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-xl p-6">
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
          <h2 className="text-lg font-semibold">Pick a time</h2>
          <p className="text-sm text-neutral-500">Times are shown in {info.clinic.timezone}.</p>
          {loading && <p className="mt-4 text-sm text-neutral-500">Loading…</p>}
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3">
            {slots.length === 0 && !loading && (
              <p className="col-span-full text-sm text-neutral-500">No times available in the next two weeks.</p>
            )}
            {slots.map((s) => (
              <button
                key={`${s.startsAt}-${s.practitionerId}`}
                onClick={() => {
                  setSlot(s);
                  setStep(3);
                }}
                className="rounded border border-neutral-200 p-2 text-left text-sm hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
              >
                <div>{new Date(s.startsAt).toLocaleString('en-IE', { timeZone: info.clinic.timezone, weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
                <div className="text-xs text-neutral-500">{s.practitionerName}</div>
              </button>
            ))}
          </div>
          <button onClick={() => setStep(1)} className="mt-6 text-sm text-blue-600 hover:underline">← Change service</button>
        </section>
      )}

      {step === 3 && slot && service && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Your details</h2>
          <p className="mt-1 text-sm text-neutral-500">
            {service.name} · {new Date(slot.startsAt).toLocaleString('en-IE', { timeZone: info.clinic.timezone })} · {slot.practitionerName}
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
      {step === 'deposit' && bookingId && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Pay deposit</h2>
            <p className="text-sm text-neutral-500">
              We hold the slot while you pay. If payment isn't completed in 15 minutes
              the booking will be released.
            </p>
          <DepositStep
            appointmentId={bookingId}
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
    <ol className="flex items-center gap-2 text-xs">
      {labels.map((l, i) => {
        const step = i + 1;
        return (
          <li key={l} className="flex items-center gap-2">
            <span
              className={
                'flex h-6 w-6 items-center justify-center rounded-full border text-xs ' +
                (step <= current
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-neutral-300 text-neutral-500 dark:border-neutral-700')
              }
            >
              {step}
            </span>
            <span className={step <= current ? 'font-medium' : 'text-neutral-500'}>{l}</span>
            {step < labels.length && <span className="mx-1 text-neutral-300 dark:text-neutral-700">—</span>}
          </li>
        );
      })}
    </ol>
  );
}
