# Item 15 — Booking page 7–10s load investigation

## What was slow

Cold load of `/book/:slug` on Vercel against Neon serverless Postgres measured
7–10 s in the brief. The first request after idle is paying for, roughly:

| Layer | Typical cold cost | Notes |
| --- | --- | --- |
| Vercel frontend ƒ cold start | ~300–600 ms | Next.js server component |
| Vercel backend ƒ cold start | ~600–1200 ms | Nest + typeorm + pg driver |
| Neon compute wake | ~1500–4000 ms | Compute scales to zero, biggest slice |
| Nest bootstrap | ~200–400 ms | ConfigModule, TypeOrmModule.forRootAsync, 11 feature modules |
| `DbBootstrapService` | 2× round trips | `SELECT pg_constraint`, `CREATE EXTENSION` every boot |
| `TypeOrmModule synchronize: true` | Varies | Reads schema and diffs against entities, every boot |
| `/public/clinics/:slug` | 3 sequential-ish queries | Clinic → (services, practitioners) parallel |

The 7–10 s figure almost all lives in Neon wake + Vercel cold starts.
Nothing on the app side is slow in isolation. The levers available to us
are **(a) stop paying for things on every boot** and **(b) let the CDN
serve warm users without round-tripping Neon at all**.

## What landed

1. **`DbBootstrapService` gated by `DB_BOOTSTRAP=true`.** It was running
   two queries on every cold start just to assert an existing constraint
   is still there. The constraint is created once per environment; it
   doesn't change. Set `DB_BOOTSTRAP=true` on one environment the first
   time you deploy (or whenever the schema changes), then leave it off.
2. **`/public/clinics/:slug` revalidate=3600 + `Cache-Control:
   s-maxage=3600, stale-while-revalidate=86400`.** The clinic name,
   services and practitioners change rarely. Warm users now hit the CDN;
   only the first user per hour (or a hard refresh) touches Neon.
3. **Clinic-not-found page is helpful** (item 19 precursor): titled,
   explains the likely cause, and links home.

With just these three, a warm page load drops to the CDN edge
(≈100 ms); the cold path is still ~Neon-wake dominated but we're no
longer compounding it with boot-time queries and no-store fetches.

## What I did NOT change (and why)

- **`synchronize: true`** — item 10 covers this. Flipping it here without
  a 0000 migration would be irreversible against a live schema.
- **Neon compute scale-to-zero** — a product setting on Neon, not an app
  change. Options: paid tier with always-on compute, or a Vercel Cron
  pinging `/health` every 4 min to keep it warm. Either is a Neon-cost
  decision, not a code change.
- **Nest module tree trimming** — the full module graph loads on cold
  boot. Splitting into multiple Vercel functions (one per route group)
  would help but is a deployment-topology decision worth its own PR.

## How to measure

Hit the deployed `/book/<slug>` after at least 10 min of idle:

```
curl -w 'DNS %{time_namelookup} | TTFB %{time_starttransfer} | Total %{time_total}\n' \
     -o /dev/null -s https://receptionist-ai-sage.vercel.app/book/grafton-dental
```

Run it twice: the first fires a cold start, the second hits a warm
instance. The gap is your room-to-improve budget.
