'use client';

import { PUBLIC_API_URL } from '../lib/api';

export default function LogoutButton() {
  async function logout() {
    await fetch(`${PUBLIC_API_URL}/auth/logout`, { method: 'POST', credentials: 'include' });
    window.location.href = '/login';
  }
  return (
    <button
      onClick={logout}
      className="w-full rounded border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-200 dark:border-neutral-700 dark:hover:bg-neutral-800"
    >
      Sign out
    </button>
  );
}
