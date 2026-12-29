# Receptionist

An AI that takes appointment bookings for clinics by web chat, with
WhatsApp coming soon. Built as a portfolio project.

- Live demo: <https://receptionist-ai-sage.vercel.app>
- Try it:   <https://receptionist-ai-sage.vercel.app/demo>
- Backend:  <https://receptionist-tau-nine.vercel.app>
- Source:   <https://github.com/uthejkarnam/Receptionist>

## What it does

A patient chats with an AI receptionist on a public web page, and the
agent can **check real availability**, **book**,
**reschedule** and **cancel** appointments against the clinic's schedule.
Clinic staff get a dashboard: upcoming appointments, every conversation,
and every tool call the AI made.

## Architecture

```
     Patient (web)                                 Patient (WhatsApp, coming soon)
          │                                               │
          ▼                                               ▼
   Next.js app  ─────────────────────▶  NestJS API  ◀────  Twilio webhook
   (Vercel)       cookie-auth / public  (Vercel ƒ)        (signed)
                                            │
                     ┌──────────────────────┼──────────────────────┐
                     ▼                      ▼                      ▼
                  Postgres             Groq (LLM +              Stripe
                  (Neon)              tool-calling)          (optional deposits)
                                            │
                                            └──  MCP server (stdio) for
                                                 Claude Desktop / IDEs
```

- **Backend** — NestJS 11 (CJS), TypeORM, Postgres (Neon), Luxon. Groq
  SDK for the LLM chat loop with tool-calling. HMAC-signed session
  cookies for the clinic dashboard; HMAC payment tokens for public pay.
- **Frontend** — Next.js 16 App Router, React 19, Tailwind 4.
- **Agent** — four tools (`check_availability`, `book_appointment`,
  `reschedule_appointment`, `cancel_appointment`) available via two
  paths: Groq SDK native tool-calling (production path used by the web
  chat and the WhatsApp webhook, default model `openai/gpt-oss-20b`), and a Model
  Context Protocol (MCP) server for interoperability with MCP-compatible
  clients. Both paths share the same tool schemas and enforce clinic +
  patient scoping in code, not just in the system prompt. See
  [`backend/src/mcp/README.md`](backend/src/mcp/README.md).
- **Security** — `ClinicGuard` on every write endpoint; cross-clinic
  entity reads return 404; Twilio HMAC-SHA1 signature verification on
  the WhatsApp webhook; Stripe signature verification on the payments
  webhook; scrypt-salted password hashes; Upstash-backed rate limits on
  login / signup / public-book / chat / demo.
- **Payments (test mode)** — Stripe Payment Intents for deposits. The
  public booking flow issues a short-lived HMAC payment token so an
  appointment UUID alone cannot be used to spin up an intent for
  someone else's booking.

## Layout

```
backend/   NestJS API (auth, admin, booking, agent, conversations, whatsapp, payments, demo, mcp)
frontend/  Next.js dashboard + public booking + /demo chat
docs/      Longer-form notes (per-item plans in chore/portfolio-hardening)
```

## Running locally

1. `docker compose up -d` — starts only Postgres. Healthchecked.
2. `cd backend && cp .env.example .env` — fill in `GROQ_API_KEY`,
   a long random `SESSION_SECRET`, and `SEED_PASSWORD` (any string, used
   for the dev login).
3. `cd backend && npm install && npm run start:dev`
4. `cd frontend && npm install && npm run dev`
5. Visit <http://localhost:3000>.

Dev login: slug `grafton-dental`, password whatever you set as
`SEED_PASSWORD`. There is no hard-coded dev password in the repo.

### Seeding

`SEED_PASSWORD=yourpw npm run seed` (from `backend/`) wipes and reseeds
two clinics:

- **Grafton Dental** — two practitioners, three services, a handful of
  sample patients and appointments. The dashboard login lives here.
- **Riverside Demo Clinic** (`demo-clinic`) — fake data used by the
  public `/demo` chat on the home page.

The seeder refuses to run when `NODE_ENV=production` unless you set
`ALLOW_PROD_SEED=true`.

### MCP server

Expose the booking tools to Claude Desktop / IDEs over stdio:

```
MCP_CLINIC_SLUG=grafton-dental npm run mcp:serve
```

The slug fixes the clinic for the lifetime of the process, so an MCP
client can never reach another tenant's data. Full setup in
[`backend/src/mcp/README.md`](backend/src/mcp/README.md).

## Deployment

Two Vercel projects, one per app:

- **Frontend** (`receptionist-ai-sage.vercel.app`) — Next.js build.
  Needs `NEXT_PUBLIC_API_URL`, `INTERNAL_API_URL`, and
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
- **Backend** (`receptionist-tau-nine.vercel.app`) — `@vercel/node`
  serverless handler. Needs the DB vars, `GROQ_API_KEY`,
  `SESSION_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `TWILIO_AUTH_TOKEN`, `TWILIO_WEBHOOK_URL`, and
  `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`.

Postgres lives on Neon's serverless tier; TLS on, no custom CA needed
(after item 10 phase A lands).

## Known limitations

These are tracked, not hidden:

- **WhatsApp.** The inbound webhook and its signature check are written,
  but Twilio is not connected yet, so the live app is web chat only.
- **Schema management.** `synchronize: true` is still on against Neon.
  The plan to move to migrations is in
  [`docs/10-migrations-and-ssl-proposal.md`](docs/10-migrations-and-ssl-proposal.md);
  it is awaiting approval and a staging Neon branch.
- **Verified SSL.** Neon's connection currently uses
  `rejectUnauthorized: false`. Phase A of item 10 flips this to `true`
  — safe, but not yet merged.
- **Deposit hold / 15-minute release.** The copy promising this has
  been removed from the UI. The design for what it would take to
  actually enforce it is in
  [`docs/13-deposit-hold-plan.md`](docs/13-deposit-hold-plan.md).
- **Reminders.** Not built; the copy that claimed this has been removed.
  Notifications in `NotificationsService` only log today.
- **Rate limits in dev.** Without `UPSTASH_REDIS_REST_URL/TOKEN` the
  rate-limit guard fails open and logs a warning. Intentional for
  local development; production needs the env vars set.
- **Tests.** Unit tests cover the slot algorithm, cross-clinic
  isolation on booking, agent tool scoping, and the session guard.
  An end-to-end test sends 10 parallel bookings for one slot to a real
  Postgres and checks that exactly one succeeds. The other flows have no
  integration test against a real database yet.
- **CI.** GitHub Actions runs lint, type-check, build, unit tests and
  the parallel-booking test against a real Postgres
  (`.github/workflows/ci.yml`).
