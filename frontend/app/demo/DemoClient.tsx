'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PUBLIC_API_URL } from '../lib/api';
import { FormattedText } from '../../components/FormattedText';

type ToolCall = { name: string; args: any; succeeded: boolean };
type Message =
  | { role: 'user' | 'agent'; text: string }
  | { role: 'tool'; call: ToolCall };

const TOOL_LABEL: Record<string, string> = {
  check_availability: 'Checked availability',
  book_appointment: 'Booked the appointment',
  reschedule_appointment: 'Rescheduled the appointment',
  cancel_appointment: 'Cancelled the appointment',
};

export default function DemoClient() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [error, setError] = useState('');

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || sending || limitReached) return;
    const userText = input;
    setInput('');
    setError('');
    setMessages((m) => [...m, { role: 'user', text: userText }]);
    setSending(true);

    try {
      const res = await fetch(`${PUBLIC_API_URL}/public/demo/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: userText }),
      });
      if (res.status === 429) {
        setError("You're sending messages too fast. Wait a moment and try again.");
        return;
      }
      if (res.status === 503) {
        setError("The demo is temporarily unavailable. Please try again later.");
        return;
      }
      if (!res.ok) {
        setError("We couldn't reach the demo just now. Please try again.");
        return;
      }
      const data = await res.json();
      const toolMsgs: Message[] = (data.toolCalls ?? [])
        .filter((c: ToolCall) => TOOL_LABEL[c.name])
        .map((c: ToolCall) => ({ role: 'tool' as const, call: c }));
      setMessages((m) => [...m, ...toolMsgs, { role: 'agent', text: data.reply ?? '' }]);
      setRemaining(typeof data.remaining === 'number' ? data.remaining : null);
      if (data.limitReached) setLimitReached(true);
    } catch {
      setError("We couldn't reach the demo just now. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col p-4 sm:p-6">
      <header className="mb-3">
        <Link href="/" className="text-sm text-blue-600 hover:underline">← Home</Link>
        <h1 className="mt-2 text-2xl font-semibold">Try the AI Receptionist</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          You're talking to the same agent real clinics use, booking into a
          sample clinic called <strong>Riverside Demo Clinic</strong>. Don't enter
          real personal or medical details — everything here is fake.
        </p>
      </header>

      <div className="mt-2 flex-1 overflow-y-auto rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950">
        {messages.length === 0 && (
          <div className="space-y-2 text-sm text-neutral-500">
            <p>Try one of these:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>"When's the next consultation available this week?"</li>
              <li>"Book me in with Dr Avery on Thursday morning."</li>
              <li>"What times does Dr Patel have on Friday?"</li>
            </ul>
          </div>
        )}
        <div className="space-y-3">
          {messages.map((m, i) => {
            if (m.role === 'tool') {
              const label = TOOL_LABEL[m.call.name] ?? m.call.name;
              return (
                <div key={i} className="flex justify-center">
                  <span
                    className={
                      'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs ' +
                      (m.call.succeeded
                        ? 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                        : 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300')
                    }
                  >
                    <span aria-hidden>⚙</span>
                    <span>{label}</span>
                  </span>
                </div>
              );
            }
            return (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={
                    'max-w-xl rounded-lg px-4 py-2 text-sm ' +
                    (m.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100')
                  }
                >
                  <FormattedText text={m.text} />
                </div>
              </div>
            );
          })}
          {sending && <p className="text-xs text-neutral-500">…</p>}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between text-xs text-neutral-500">
        <span>
          {remaining === null
            ? 'Demo clinic — fake data only'
            : limitReached
              ? 'Demo limit reached — try again tomorrow.'
              : `${remaining} message${remaining === 1 ? '' : 's'} left in this demo`}
        </span>
      </div>

      <form onSubmit={send} className="mt-3 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={limitReached ? 'Demo limit reached' : 'Ask the receptionist…'}
          disabled={limitReached}
          className="flex-1 rounded border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
        />
        <button
          type="submit"
          disabled={sending || limitReached}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
