# Receptionist

AI receptionist for clinics. A patient can book, reschedule or cancel on
WhatsApp or a public web page; clinic staff get a dashboard. Built as a
learning project.

## Stack

- **Backend** — NestJS 12, TypeORM, Postgres 17, Luxon. Groq SDK for the
  LLM chat loop with tool-calling. HMAC-signed session cookies for the
  clinic admin.
- **Frontend** — Next.js 16 App Router, React 19, Tailwind 4.
- **Agent** — Four tools (`check_availability`, `book_appointment`,
  `reschedule_appointment`, `cancel_appointment`) available via two
  paths: Groq SDK native tool-calling (production path used by the chat
  and WhatsApp agent, default model `openai/gpt-oss-20b`), and a Model
  Context Protocol (MCP) server for interoperability with MCP-compatible
  clients (Claude Desktop, IDEs, other LLMs). Both paths share the same
  tool implementations — see [`backend/src/mcp/README.md`](backend/src/mcp/README.md).
- **Ops** — Postgres in Docker; multi-stage Dockerfiles for both apps.

## Layout

```
backend/   NestJS API (auth, admin, booking, agent, conversations, whatsapp)
frontend/  Next.js dashboard + public patient booking
```

## Running (local dev)

1. `docker compose up -d` — starts only Postgres. Healthchecked.
2. `cd backend && cp .env.example .env` — fill in `GROQ_API_KEY` and
   a long random `SESSION_SECRET`.
3. `cd backend && npm install && npm run start:dev`
4. `cd frontend && npm install && npm run dev`
5. Visit <http://localhost:3000>. Dev login: slug `grafton-dental`,
   password `letmein`.

## Running (full stack via Compose)

```
GROQ_API_KEY=... SESSION_SECRET=... docker compose --profile full up --build
```

Default `docker compose up` brings up only Postgres, so you can still
run `npm run dev` against it for faster iteration. The `full` profile
adds the backend + frontend containers.

## Seeding

`cd backend && npm run seed` wipes and reseeds Grafton Dental with two
practitioners, services, hours (Mon–Fri), five patients, and a few
appointments.

## URLs

- Dashboard: <http://localhost:3000/overview>
- Public patient booking: <http://localhost:3000/book/grafton-dental>
- WhatsApp webhook: `POST http://localhost:3001/whatsapp/webhook`
- Agent chat endpoint: `POST http://localhost:3001/agent/chat`

## Known limitations

- Jest + current NestJS ESM output: `BookingService` unit tests are
  written but the shared project jest/ts-jest setup can't load
  `@nestjs/common` as CJS. The e2e tests work. Needs a follow-up.
- Notifications only log; no SMS/email delivery.
- No deposit payments yet (Stripe hook points — `Clinic.depositCents`
  and `Appointment.depositStatus` — are in the schema).
