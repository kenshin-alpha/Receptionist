import type { Metadata } from 'next';
import SignupForm from './SignupForm';

export const metadata: Metadata = { title: 'Create a clinic account' };

export default function SignupPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 dark:bg-neutral-950">
      <div className="w-full max-w-sm rounded-lg border border-neutral-200 bg-white p-8 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h1 className="text-xl font-semibold">Create a clinic account</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Pick a short slug — patients and staff will use it to sign in.
        </p>
        <SignupForm />
      </div>
    </div>
  );
}
