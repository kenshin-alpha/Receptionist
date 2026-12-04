import Link from 'next/link';
import { formatDateTime } from '../../../lib/api';
import { api } from '../../../lib/api.server';

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await api.getConversation(id).catch(() => null);
  if (!data) {
    return (
      <div className="p-8">
        <h1 className="text-2xl font-semibold">Conversation not found</h1>
        <Link href="/conversations" className="mt-4 inline-block text-sm text-blue-600 hover:underline">← Back</Link>
      </div>
    );
  }
  const { conversation, messages, actions } = data;

  const timeline: Array<
    | { kind: 'message'; createdAt: string; data: (typeof messages)[number] }
    | { kind: 'action'; createdAt: string; data: (typeof actions)[number] }
  > = [
    ...messages.map((m: any) => ({ kind: 'message' as const, createdAt: m.createdAt, data: m })),
    ...actions.map((a: any) => ({ kind: 'action' as const, createdAt: a.createdAt, data: a })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <div className="p-8">
      <Link href="/conversations" className="text-sm text-blue-600 hover:underline">← Conversations</Link>
      <h1 className="mt-2 text-2xl font-semibold">{conversation.patient?.name ?? 'Unknown patient'}</h1>
      <p className="mt-1 text-sm text-neutral-500">
        {conversation.channel} · {conversation.channelIdentifier} · started {formatDateTime(conversation.createdAt)}
      </p>

      <div className="mt-6 space-y-3">
        {timeline.length === 0 && <p className="text-sm text-neutral-500">No messages yet.</p>}
        {timeline.map((item) => {
          if (item.kind === 'message') {
            const m = item.data;
            const isAgent = m.role === 'agent';
            return (
              <div key={`m-${m.id}`} className={`flex ${isAgent ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={
                    'max-w-xl rounded-lg px-4 py-2 text-sm ' +
                    (isAgent
                      ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
                      : 'bg-blue-600 text-white')
                  }
                >
                  <div className="mb-1 text-xs opacity-60">
                    {m.role} · {formatDateTime(m.createdAt)}
                  </div>
                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>
              </div>
            );
          }
          const a = item.data;
          return (
            <div key={`a-${a.id}`} className="flex justify-center">
              <details className="w-full max-w-2xl rounded border border-dashed border-neutral-300 bg-neutral-50 p-2 text-xs dark:border-neutral-700 dark:bg-neutral-900">
                <summary className="cursor-pointer">
                  <span
                    className={
                      'mr-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ' +
                      (a.succeeded
                        ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                        : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200')
                    }
                  >
                    tool
                  </span>
                  <span className="font-mono">{a.toolName}</span>
                  <span className="ml-2 text-neutral-500">{formatDateTime(a.createdAt)}</span>
                </summary>
                <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                  <div>
                    <div className="mb-1 font-semibold text-neutral-500">input</div>
                    <pre className="overflow-x-auto rounded bg-black/5 p-2 dark:bg-white/5">
                      {JSON.stringify(a.input, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 font-semibold text-neutral-500">output</div>
                    <pre className="overflow-x-auto rounded bg-black/5 p-2 dark:bg-white/5">
                      {JSON.stringify(a.output, null, 2)}
                    </pre>
                  </div>
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </div>
  );
}
