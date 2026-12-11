# Quickstart: validate R0.3 (Postgres foundation)

Run from the repository root. Setup and environment: [docs/development.md](../../docs/development.md).
API and commands: [contracts/db-package-api.md](contracts/db-package-api.md).

## Prerequisites

```bash
bun install
cp -n .env.example .env        # DATABASE_URL=postgres://sirius:sirius@localhost:5432/sirius
bun run infra:up               # core profile, waits until healthy (R0.1)
```

## 1. Unit gates (no database needed) — US2, US4, SC-007, SC-008

```bash
docker compose -f infra/compose/docker-compose.yml --profile core stop postgres   # prove no DB is needed
bun test packages/db
bun run typecheck
grep -rn "MOCK(R0.3" apps packages            # expect no output
docker compose -f infra/compose/docker-compose.yml --profile core start postgres
```

Expected: the in-memory outbox contract cases, poller cases (fake clock), drift check, migration
order check, boundary checks and the `@ts-expect-error` check of `appendOutbox` all pass.

Drift check fails on purpose: add a column to `packages/db/src/schema/outbox.ts`, run
`bun test packages/db/src/migrations.test.ts`, see "schema and migrations disagree: run
`bun run db:generate`", then revert.

## 2. Migrate the local database — US2, SC-001

```bash
bun run db:migrate     # "applied 1 migrations" on a fresh volume
bun run db:migrate     # "applied 0 migrations"
docker compose -f infra/compose/docker-compose.yml exec postgres psql -U sirius -c '\d outbox'
```

Unavailable database (SC-005): `DATABASE_URL=postgres://sirius:sirius@localhost:1/sirius bun run db:migrate`
exits non-zero within 6 s, printing `postgres://sirius@localhost:1/sirius` and no password.

## 3. Integration tests — US1–US4, SC-001–SC-006

```bash
bun run test:integration
```

Covers, each in its own temporary database: reachability and the closed-port failure; migrate from
empty, re-run, two concurrent runs, a failing hand-written migration rolled back; append committed vs
rolled back; the outbox contract test against Postgres; two pollers over 1,000 rows (each handled
once); a failing handler; a terminated backend while holding a batch; a handler past the claim timeout;
a poller recovering after its database refuses connections for a while (`ALTER DATABASE … ALLOW_CONNECTIONS false` plus `pg_terminate_backend`, then `true`); latency of one row
to the handler under 2 s.

After the run: `psql -U sirius -c "select datname from pg_database where datname like 'sirius_test_%'"`
lists nothing older than one hour.

## 4. Boundary check fails on purpose — US4

Add `import { InMemoryOutbox } from "@open-sirius/db/testing";` to `apps/campaign-api/src/app.ts` (and
the dependency to its package.json), run `bun test packages/db/src/boundaries.test.ts`, see it name the
file, then revert.
