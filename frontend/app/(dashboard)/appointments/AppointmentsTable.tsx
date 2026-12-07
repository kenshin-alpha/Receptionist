'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Appointment, formatDateTime, PUBLIC_API_URL } from '../../lib/api';

export default function AppointmentsTable({ rows, timezone }: { rows: Appointment[]; timezone: string }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function cancel(id: string) {
    if (!confirm('Cancel this appointment?')) return;
    setBusyId(id);
    await fetch(`${PUBLIC_API_URL}/booking/appointments/${id}/cancel`, {
      method: 'PATCH',
      credentials: 'include',
    });
    setBusyId(null);
    router.refresh();
  }

  async function reschedule(id: string) {
    const when = prompt('New start time in ISO (e.g. 2027-01-05T10:00:00Z)');
    if (!when) return;
    setBusyId(id);
    const res = await fetch(`${PUBLIC_API_URL}/booking/appointments/${id}/reschedule`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ startsAt: when }),
    });
    setBusyId(null);
    if (!res.ok) alert('Could not reschedule — slot may be taken.');
    router.refresh();
  }

  return (
    <div className="overflow-hidden rounded border border-neutral-200 dark:border-neutral-800">
      <table className="w-full text-sm">
        <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500 dark:bg-neutral-900">
          <tr>
            <th className="px-4 py-2">Patient</th>
            <th className="px-4 py-2">Service</th>
            <th className="px-4 py-2">Practitioner</th>
            <th className="px-4 py-2">When</th>
            <th className="px-4 py-2">Status</th>
            <th className="px-4 py-2">Deposit</th>
            <th className="px-4 py-2"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-6 text-center text-neutral-500">
                No appointments.
              </td>
            </tr>
          )}
          {rows.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-2">{a.patient?.name ?? '—'}</td>
              <td className="px-4 py-2">{a.service?.name ?? '—'}</td>
              <td className="px-4 py-2">{a.practitioner?.name ?? '—'}</td>
              <td className="px-4 py-2">{formatDateTime(a.startsAt, timezone)}</td>
              <td className="px-4 py-2">
                <span
                  className={
                    'rounded px-2 py-0.5 text-xs ' +
                    (a.status === 'booked'
                      ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                      : a.status === 'cancelled'
                      ? 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                      : 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200')
                  }
                >
                  {a.status}
                </span>
              </td>
              <td className="px-4 py-2">
                {a.depositStatus === 'paid' ? (
                  <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-900 dark:text-green-200">paid</span>
                ) : a.depositStatus === 'required' ? (
                  <span className="rounded bg-yellow-100 px-2 py-0.5 text-xs text-yellow-900 dark:bg-yellow-900 dark:text-yellow-200">pending</span>
                ) : (
                  <span className="text-xs text-neutral-400">—</span>
                )}
              </td>
              <td className="px-4 py-2 text-right">
                {a.status === 'booked' && (
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => reschedule(a.id)}
                      disabled={busyId === a.id}
                      className="rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                    >
                      Reschedule
                    </button>
                    <button
                      onClick={() => cancel(a.id)}
                      disabled={busyId === a.id}
                      className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
