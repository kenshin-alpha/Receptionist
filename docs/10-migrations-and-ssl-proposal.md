# Item 10 — Migrations + verified SSL (proposal, awaiting approval)

**Not applied.** This change touches schema management and the DB connection; we agreed to wait for your approval before touching production data.

## What's there today

`backend/src/app.module.ts`:

```ts
synchronize: true,
ssl: configService.get('DB_HOST')?.includes('neon.tech')
    ? { rejectUnauthorized: false }
    : false,
```

Risks:

1. `synchronize: true` in production rewrites the schema on boot from entity
   decorators. Any mistake — a renamed column, a removed field, an added
   `@Unique` — drops or rewrites a column silently. Lost data is likely rather
   than possible.
2. `rejectUnauthorized: false` disables TLS cert verification. The connection
   is still encrypted but no longer authenticated, which defeats half the point
   of SSL and makes MITM against Neon viable from any compromised hop.

## Proposed move

### Phase A — Verified SSL (safe, no data touched)

Switch to Node's bundled Mozilla CA bundle. Neon ships a Let's Encrypt chain
that Node's default store already trusts, so no custom CA file is needed.

```ts
ssl: configService.get('DB_HOST')?.includes('neon.tech')
    ? { rejectUnauthorized: true }
    : false,
```

**Rollout:** deploy to a preview branch first, run a cold-start smoke test against the Neon-connected backend, then promote. Rollback is a one-line revert.

### Phase B — Move to migrations

1. Add TypeORM CLI (`typeorm`) as a dev dep; keep runtime `typeorm` unchanged.
2. Freeze the current schema: `typeorm migration:generate` against a Neon
   branch of the current prod DB. This produces an `0000_initial.ts` that
   matches what's in prod today. Commit it.
3. Flip `synchronize: false` in `app.module.ts`. Add
   `migrationsRun: true` so pending migrations apply on boot.
4. All future schema changes go in `migrations/`, generated from entity diffs
   and reviewed in PRs.

**Rollout order:** merge the generated 0000 and the flip in the same PR, deploy
to a staging Neon branch that has a copy of prod data, verify no migration
runs on first boot (because 0000 matches), then promote.

**Risk:** if the generated 0000 drifts from actual prod schema (because
`synchronize: true` has been applying ad hoc changes nobody tracked), the
first deploy of phase B could try to ALTER columns. Mitigation: dry-run the
migration against a Neon branch first and inspect the SQL before promoting.

### Phase C — CI check

Add a CI job that runs
`typeorm migration:generate -n _check -d ormconfig.ts --dryRun` against the
entities. If anything is generated, the diff is a schema change without a
migration — fail the build. Prevents a future `synchronize: true` accident.

## What I need from you

1. Approve Phase A standalone (verified SSL only). Low risk, immediate win.
2. Decide whether to schedule Phase B now or after the portfolio hardening
   work. It needs a Neon staging branch of prod data to validate the 0000.
3. Point at (or create) the Neon staging branch I can dry-run against.

I'll stop here on item 10 until you reply.
