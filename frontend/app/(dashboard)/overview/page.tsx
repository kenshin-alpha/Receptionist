import { api } from '../../lib/api.server';
import { formatDateTime } from '../../lib/api';

export default async function OverviewPage() {
  const { clinic } = await api.me();
  if (!clinic) return null;
  const summary = await api.summary(clinic.id).catch(() => ({
    upcomingCount: 0,
    nextUp: [] as any[],
    totalConversations: 0,
  }));

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">Overview</h1>
      <p className="mt-1 text-sm text-neutral-500">{clinic.name}</p>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard label="Upcoming appointments" value={summary.upcomingCount} />
        <StatCard label="Total conversations" value={summary.totalConversations} />
        <StatCard label="Booking link" value={`/book/${clinic.slug}`} small />
      </div>

      <h2 className="mt-10 text-lg font-semibold">Next up</h2>
      <div className="mt-3 overflow-hidden rounded border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500 dark:bg-neutral-900">
            <tr>
              <th className="px-4 py-2">Patient</th>
              <th className="px-4 py-2">Service</th>
              <th className="px-4 py-2">Practitioner</th>
              <th className="px-4 py-2">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {summary.nextUp.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-neutral-500">
                  Nothing scheduled.
                </td>
              </tr>
            )}
            {summary.nextUp.map((a: any) => (
              <tr key={a.id}>
                <td className="px-4 py-2">{a.patient?.name ?? '—'}</td>
                <td className="px-4 py-2">{a.service?.name ?? '—'}</td>
                <td className="px-4 py-2">{a.practitioner?.name ?? '—'}</td>
                <td className="px-4 py-2">{formatDateTime(a.startsAt, clinic.timezone)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({ label, value, small }: { label: string; value: string | number; small?: boolean }) {
  return (
    <div className="rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="text-xs uppercase tracking-wider text-neutral-500">{label}</div>
      <div className={`mt-1 font-semibold ${small ? 'break-all text-sm' : 'text-2xl'}`}>{value}</div>
    </div>
  );
}
