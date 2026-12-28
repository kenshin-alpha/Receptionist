'use client';

import { useState } from 'react';
import { Clinic, Patient, Practitioner, PUBLIC_API_URL, Service } from '../../lib/api';
import { FormattedText } from '../../../components/FormattedText';

export default function ChatClient({
  boot,
}: {
  boot: { clinic: Clinic; practitioners: Practitioner[]; services: Service[]; patients: Patient[] };
}) {
  const [patientId, setPatientId] = useState(boot.patients[0]?.id ?? '');
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<{ role: 'user' | 'agent'; text: string }[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || !patientId) return;
    const userText = input;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: userText }]);
    setSending(true);
    try {
      const res = await fetch(`${PUBLIC_API_URL}/agent/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          patientId,
          message: userText,
          conversationId,
        }),
      });
      const data = await res.json();
      setConversationId(data.conversationId);
      setMessages((m) => [...m, { role: 'agent', text: data.reply ?? '(no reply)' }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-screen flex-col p-8">
      <h1 className="text-2xl font-semibold">Test chat</h1>
      <div className="mt-2 flex items-center gap-3 text-sm">
        <label>
          Pretend to be:{' '}
          <select
            value={patientId}
            onChange={(e) => {
              setPatientId(e.target.value);
              setConversationId(undefined);
              setMessages([]);
            }}
            className="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700 dark:bg-neutral-800"
          >
            {boot.patients.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 flex-1 overflow-y-auto rounded border border-neutral-200 p-4 dark:border-neutral-800">
        {messages.length === 0 && (
          <p className="text-sm text-neutral-500">Say hello to the receptionist.</p>
        )}
        <div className="space-y-3">
          {messages.map((m, i) => (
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
          ))}
          {sending && <p className="text-xs text-neutral-500">…</p>}
        </div>
      </div>

      <form onSubmit={send} className="mt-3 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          className="flex-1 rounded border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
        />
        <button
          type="submit"
          disabled={sending}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
