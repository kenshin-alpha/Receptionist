import type { Metadata } from 'next';
import Link from 'next/link';
import LoginForm from './LoginForm';

export const metadata: Metadata = { title: 'Clinic sign-in' };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 p-6 dark:bg-neutral-950">
      <div className="w-full max-w-sm">
        <Link href="/" className="text-sm text-blue-600 hover:underline">← Home</Link>
        <div className="mt-3 rounded-lg border border-neutral-200 bg-white p-8 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
          <h1 className="text-xl font-semibold">Clinic sign-in</h1>
          <p className="mt-1 text-sm text-neutral-500">Use your clinic slug and password.</p>
          <LoginForm />
          <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-400">
            New here?{' '}
            <Link href="/signup" className="text-blue-600 hover:underline">
              Create a clinic account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
