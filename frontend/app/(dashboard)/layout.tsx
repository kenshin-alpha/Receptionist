import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '../lib/api.server';
import LogoutButton from './LogoutButton';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { clinic } = await api.me();
  if (!clinic) redirect('/login');

  const nav = [
    { href: '/overview', label: 'Overview' },
    { href: '/appointments', label: 'Appointments' },
    { href: '/conversations', label: 'Conversations' },
    { href: '/chat', label: 'Test chat' },
    { href: '/admin', label: 'Admin' },
  ];

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-r border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950">
        <div className="mb-6">
          <div className="text-xs uppercase tracking-wider text-neutral-500">Clinic</div>
          <div className="truncate font-semibold">{clinic.name}</div>
        </div>
        <nav className="space-y-1 text-sm">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="block rounded px-3 py-2 hover:bg-neutral-200 dark:hover:bg-neutral-800"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-8">
          <LogoutButton />
        </div>
      </aside>
      <main className="flex-1">{children}</main>
    </div>
  );
}
