import { api } from '../../lib/api.server';
import AdminClient from './AdminClient';

export default async function AdminPage() {
  const [services, practitioners, hours] = await Promise.all([
    api.listServices().catch(() => []),
    api.listPractitioners().catch(() => []),
    api.listHours().catch(() => []),
  ]);
  return <AdminClient services={services} practitioners={practitioners} hours={hours} />;
}
