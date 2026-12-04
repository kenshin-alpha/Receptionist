import { api } from '../../lib/api.server';
import AppointmentsTable from './AppointmentsTable';

export default async function AppointmentsPage() {
  const { clinic } = await api.me();
  if (!clinic) return null;
  const appts = await api.listAppointments().catch(() => []);
  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">Appointments</h1>
      <p className="mt-1 text-sm text-neutral-500">{clinic.name} · {clinic.timezone}</p>
      <div className="mt-6">
        <AppointmentsTable rows={appts} timezone={clinic.timezone} />
      </div>
    </div>
  );
}
