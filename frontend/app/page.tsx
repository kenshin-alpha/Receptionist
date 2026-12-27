import Link from 'next/link';

export default function WelcomePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 p-6 dark:bg-neutral-950">
      <div className="w-full max-w-xl text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          AI Receptionist
        </h1>
        <p className="mt-4 text-base text-neutral-600 dark:text-neutral-400">
          Let an AI handle bookings and patient chat for your clinic — on WhatsApp and the web.
        </p>

        <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/signup"
            className="w-full rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 sm:w-auto"
          >
            Create clinic account
          </Link>
          <Link
            href="/login"
            className="w-full rounded-md border border-neutral-300 px-5 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900 sm:w-auto"
          >
            Sign in
          </Link>
        </div>

        <ul className="mx-auto mt-12 grid max-w-md gap-3 text-left text-sm text-neutral-600 dark:text-neutral-400">
          <li>• Automated appointment booking across WhatsApp and the web</li>
          <li>• Multi-practitioner scheduling with optional deposits</li>
          <li>• Live chat with every patient in one inbox</li>
        </ul>
      </div>
    </div>
  );
}
