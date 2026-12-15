'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PUBLIC_API_URL } from '../lib/api';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export default function SignupForm() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [timezone, setTimezone] = useState(
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Europe/Dublin',
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function onNameChange(v: string) {
    setName(v);
    if (!slugTouched) setSlug(slugify(v));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${PUBLIC_API_URL}/auth/signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, slug, password, timezone }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setError('That slug is already taken.');
        } else if (res.status === 400 && data?.message) {
          setError(Array.isArray(data.message) ? data.message[0] : String(data.message));
        } else {
          setError('Could not create account.');
        }
        return;
      }
      window.location.href = '/overview';
    } catch {
      setError('Could not reach server');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <label className="block text-sm">
        <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Clinic name</span>
        <input
          className="w-full rounded border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          required
          minLength={2}
          maxLength={80}
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Slug</span>
        <input
          className="w-full rounded border border-neutral-300 px-3 py-2 font-mono text-xs dark:border-neutral-700 dark:bg-neutral-800"
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          pattern="[a-z0-9]([a-z0-9-]*[a-z0-9])?"
          required
          minLength={3}
          maxLength={40}
        />
        <span className="mt-1 block text-xs text-neutral-500">
          Lowercase letters, digits, and dashes.
        </span>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Password</span>
        <input
          type="password"
          className="w-full rounded border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-neutral-700 dark:text-neutral-300">Timezone</span>
        <input
          className="w-full rounded border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          required
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {loading ? 'Creating…' : 'Create account'}
      </button>
      <p className="text-center text-xs text-neutral-500">
        Already have an account?{' '}
        <Link href="/login" className="text-blue-600 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
