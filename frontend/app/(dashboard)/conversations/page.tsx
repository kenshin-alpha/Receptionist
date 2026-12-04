import Link from 'next/link';
import { formatDateTime } from '../../lib/api';
import { api } from '../../lib/api.server';

export default async function ConversationsPage() {
  const { clinic } = await api.me();
  if (!clinic) return null;
  const conversations = await api.listConversations(clinic.id).catch(() => []);

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">Conversations</h1>
      <p className="mt-1 text-sm text-neutral-500">{clinic.name}</p>

      {conversations.length === 0 ? (
        <p className="mt-6 text-sm text-neutral-500">
          No conversations yet. Try the{' '}
          <Link href="/chat" className="text-blue-600 hover:underline">test chat</Link>.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {conversations.map((c: any) => (
            <li key={c.id}>
              <Link
                href={`/conversations/${c.id}`}
                className="block px-4 py-3 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-900"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">{c.patient?.name ?? 'Unknown patient'}</div>
                    <div className="text-xs text-neutral-500">{c.channel} · {c.channelIdentifier}</div>
                  </div>
                  <div className="text-xs text-neutral-500">{formatDateTime(c.createdAt, clinic.timezone)}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
