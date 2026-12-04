'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DAYS, Hours, Practitioner, PUBLIC_API_URL, Service, formatPrice } from '../../lib/api';

type Tab = 'services' | 'practitioners' | 'hours';

export default function AdminClient({
  services,
  practitioners,
  hours,
}: {
  services: Service[];
  practitioners: Practitioner[];
  hours: Hours[];
}) {
  const [tab, setTab] = useState<Tab>('services');
  const router = useRouter();

  function refresh() {
    router.refresh();
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <div className="mt-4 flex gap-2 border-b border-neutral-200 dark:border-neutral-800">
        {(['services', 'practitioners', 'hours'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={
              'px-3 py-2 text-sm capitalize ' +
              (tab === t
                ? 'border-b-2 border-blue-600 font-medium'
                : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200')
            }
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'services' && <ServicesPanel rows={services} onChange={refresh} />}
      {tab === 'practitioners' && <PractitionersPanel rows={practitioners} onChange={refresh} />}
      {tab === 'hours' && <HoursPanel rows={hours} onChange={refresh} />}
    </div>
  );
}

function ServicesPanel({ rows, onChange }: { rows: Service[]; onChange: () => void }) {
  const [name, setName] = useState('');
  const [mins, setMins] = useState(30);
  const [price, setPrice] = useState(5000);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await fetch(`${PUBLIC_API_URL}/admin/services`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, durationMinutes: mins, priceCents: price }),
    });
    setName('');
    onChange();
  }

  async function del(id: string) {
    if (!confirm('Delete this service?')) return;
    await fetch(`${PUBLIC_API_URL}/admin/services/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    onChange();
  }

  return (
    <div className="mt-6 space-y-6">
      <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded border border-neutral-200 p-4 dark:border-neutral-800">
        <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Minutes"><input type="number" className={inputCls} value={mins} onChange={(e) => setMins(Number(e.target.value))} required /></Field>
        <Field label="Price (cents)"><input type="number" className={inputCls} value={price} onChange={(e) => setPrice(Number(e.target.value))} required /></Field>
        <button className={primaryBtn}>Add</button>
      </form>
      <SimpleTable
        headers={['Name', 'Duration', 'Price', '']}
        rows={rows.map((r) => [
          r.name,
          `${r.durationMinutes} min`,
          formatPrice(r.priceCents),
          <button key="d" onClick={() => del(r.id)} className={dangerBtn}>Delete</button>,
        ])}
      />
    </div>
  );
}

function PractitionersPanel({ rows, onChange }: { rows: Practitioner[]; onChange: () => void }) {
  const [name, setName] = useState('');

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await fetch(`${PUBLIC_API_URL}/admin/practitioners`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    setName('');
    onChange();
  }

  async function del(id: string) {
    if (!confirm('Delete this practitioner?')) return;
    await fetch(`${PUBLIC_API_URL}/admin/practitioners/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    onChange();
  }

  return (
    <div className="mt-6 space-y-6">
      <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded border border-neutral-200 p-4 dark:border-neutral-800">
        <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <button className={primaryBtn}>Add</button>
      </form>
      <SimpleTable
        headers={['Name', '']}
        rows={rows.map((r) => [r.name, <button key="d" onClick={() => del(r.id)} className={dangerBtn}>Delete</button>])}
      />
    </div>
  );
}

function HoursPanel({ rows, onChange }: { rows: Hours[]; onChange: () => void }) {
  const [dayOfWeek, setDay] = useState(0);
  const [opensAt, setOpens] = useState('09:00');
  const [closesAt, setCloses] = useState('17:00');

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await fetch(`${PUBLIC_API_URL}/admin/hours`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dayOfWeek, opensAt, closesAt }),
    });
    onChange();
  }

  async function del(id: string) {
    if (!confirm('Delete this window?')) return;
    await fetch(`${PUBLIC_API_URL}/admin/hours/${id}`, { method: 'DELETE', credentials: 'include' });
    onChange();
  }

  return (
    <div className="mt-6 space-y-6">
      <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded border border-neutral-200 p-4 dark:border-neutral-800">
        <Field label="Day">
          <select className={inputCls} value={dayOfWeek} onChange={(e) => setDay(Number(e.target.value))}>
            {DAYS.map((d, i) => (
              <option key={i} value={i}>{d}</option>
            ))}
          </select>
        </Field>
        <Field label="Opens"><input className={inputCls} value={opensAt} onChange={(e) => setOpens(e.target.value)} placeholder="09:00" /></Field>
        <Field label="Closes"><input className={inputCls} value={closesAt} onChange={(e) => setCloses(e.target.value)} placeholder="17:00" /></Field>
        <button className={primaryBtn}>Add</button>
      </form>
      <SimpleTable
        headers={['Day', 'Opens', 'Closes', '']}
        rows={rows.map((r) => [
          DAYS[r.dayOfWeek] ?? r.dayOfWeek,
          r.opensAt,
          r.closesAt,
          <button key="d" onClick={() => del(r.id)} className={dangerBtn}>Delete</button>,
        ])}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs">
      <span className="mb-1 block text-neutral-500">{label}</span>
      {children}
    </label>
  );
}

function SimpleTable({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-hidden rounded border border-neutral-200 dark:border-neutral-800">
      <table className="w-full text-sm">
        <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500 dark:bg-neutral-900">
          <tr>
            {headers.map((h, i) => <th key={i} className="px-4 py-2">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {rows.length === 0 && (
            <tr><td colSpan={headers.length} className="px-4 py-6 text-center text-neutral-500">Nothing yet.</td></tr>
          )}
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => <td key={j} className="px-4 py-2">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const inputCls =
  'rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-800';
const primaryBtn =
  'rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700';
const dangerBtn =
  'rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950';
