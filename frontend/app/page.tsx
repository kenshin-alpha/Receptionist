import Link from 'next/link';

const REPO_URL = 'https://github.com/kenshin-alpha/Receptionist';

export default function WelcomePage() {
  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950">
      <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        <header className="text-center">
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-neutral-500">
            Portfolio project
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-neutral-900 sm:text-5xl dark:text-neutral-100">
            AI Receptionist
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-neutral-600 dark:text-neutral-400">
            An AI that takes appointment bookings for clinics by chat, on the
            web or WhatsApp. It talks to patients, checks availability, and
            writes to a real calendar.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/demo"
              className="w-full rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 sm:w-auto"
            >
              Try the AI receptionist
            </Link>
            <Link
              href="/book/demo-clinic"
              className="w-full rounded-md border border-neutral-300 px-5 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 sm:w-auto dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
            >
              See the booking page
            </Link>
          </div>
          <p className="mt-3 text-xs text-neutral-500">
            The demo uses fake data. Please don't enter real personal or medical details.
          </p>
        </header>

        <section className="mt-16">
          <h2 className="text-center text-sm font-semibold uppercase tracking-wider text-neutral-500">
            How it works
          </h2>
          <ol className="mx-auto mt-6 grid max-w-2xl gap-6 sm:grid-cols-3">
            <Step n={1} title="A clinic signs up">
              Creates an account, sets its hours, services, practitioners and
              any deposit it wants to take.
            </Step>
            <Step n={2} title="Patients chat with the AI">
              Over WhatsApp or a public booking link. The agent uses tools to
              check real availability and write to the schedule.
            </Step>
            <Step n={3} title="Clinic sees everything">
              A dashboard shows upcoming appointments, every conversation and
              every tool call the AI made.
            </Step>
          </ol>
        </section>

        <section className="mt-16 rounded-lg border border-neutral-200 bg-white p-6 text-sm dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="font-semibold">For clinics</h2>
          <p className="mt-2 text-neutral-600 dark:text-neutral-400">
            Create an account to try it with your own services and hours.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
            >
              Create clinic account
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
            >
              Sign in
            </Link>
          </div>
        </section>

        <footer className="mt-16 text-center text-xs text-neutral-500">
          <p>
            Built as a portfolio project.{' '}
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              Source on GitHub
            </a>
            .
          </p>
          <p className="mt-2">
            NestJS · Next.js · TypeORM · Postgres · Groq · Stripe (test mode) ·
            Twilio
          </p>
        </footer>
      </main>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="rounded-lg border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-medium text-white">
        {n}
      </span>
      <h3 className="mt-3 text-sm font-semibold">{title}</h3>
      <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">{children}</p>
    </li>
  );
}
