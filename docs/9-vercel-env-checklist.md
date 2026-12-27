# Vercel environment variable checklist

**Names only.** Do not paste values into chat, PR comments, issue trackers,
or screenshots. Set values directly in Vercel's dashboard.

## Backend project (`receptionist-tau-nine`)

Required:

- `DB_HOST`
- `DB_PORT`
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `SESSION_SECRET`
- `GROQ_API_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_WEBHOOK_URL`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `CORS_ORIGINS`
- `NODE_ENV`

Optional:

- `GROQ_MODEL`
- `PORT`

Deliberately absent in production (safety):

- `DB_BOOTSTRAP` — the overlap exclusion is now declared on the entity, so
  this env var is no longer needed. Remove it if it was set previously.
- `ALLOW_PROD_SEED` — the seed script is destructive and must never run
  against production. Use the `seed:demo` script instead for the demo
  clinic.
- `SEED_PASSWORD` — only needed where `seed`/`seed:demo` is run (not on
  production).

## Frontend project (`receptionist-ai-sage`)

Required:

- `NEXT_PUBLIC_API_URL`
- `INTERNAL_API_URL`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`

Should NOT be set on the frontend project (these belong to the backend):

- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `SESSION_SECRET`
- `GROQ_API_KEY`, `GROQ_MODEL`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `TWILIO_AUTH_TOKEN`, `TWILIO_WEBHOOK_URL`
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`

## Safety consequences if any required var is missing

- No `UPSTASH_REDIS_REST_URL` / `_TOKEN` in production → the public demo
  endpoint refuses requests with 503, and dashboard login / signup /
  public-book are no longer rate-limited. Fix both ASAP.
- No `TWILIO_AUTH_TOKEN` in production → the WhatsApp webhook refuses
  with 401. Inbound WhatsApp messages stop working.
- No `SESSION_SECRET` → every request through `ClinicGuard` throws. The
  dashboard is unusable.
- No `STRIPE_WEBHOOK_SECRET` → deposit webhooks 400 and no appointment
  flips to `deposit_status = 'paid'`.
