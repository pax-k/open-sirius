# campaign-api: agent notes

Control-plane app for CRUD on every control-plane entity, the start of [flow 1](../../ARCHITECTURE.md#1-control-plane--hot-path). Routes, the run command and what is mocked are in [README.md](README.md); the route contracts are in `packages/api`.

## Rules here

- Only writer of campaign config, outbox rows, transcode jobs, creative source files and rendition records ([State and counters](../../ARCHITECTURE.md#state-and-counters), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)). Every change writes its outbox row in the same Postgres transaction ([ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)).
- Config reaches the hot path only through the outbox and `snapshot-builder`; never write Valkey or MinIO snapshots from here ([constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- The HTTP contract lives in `packages/api` (`campaignRoutes`) and tables in `packages/db`: change the contract there first, then mount it here ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Money fields are integer micros (`Micros`, [ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- Postgres down: writes fail with an error; the hot path keeps serving the last snapshot ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- Auth: today writes accept the `packages/auth` dev token. From R0.8 the app checks Better Auth sessions (401 with no session, 403 on a role or tenant mismatch) and never issues them; the console is the only auth writer ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).
- `InMemoryCampaignStore` is a test double imported by production code under `MOCK(R1.1)`; R1.1 moves it to the `testing` export of `packages/api`. Don't build on it ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).

## Working on it

- Roadmap entries: R0.5 (readiness), R0.8 (sessions), R1.1 (Postgres store and outbox), R3.3 (deals, floors), R4.1 (upload, renditions) in [ROADMAP.md](../../ROADMAP.md). Markers: `grep -rn "MOCK(" apps/campaign-api/src`.
- Tests: `bun test apps/campaign-api` for unit tests through `app.request(...)`. Postgres and MinIO work adds `*.integration.test.ts` files run with `bun run test:integration` ([docs/testing.md](../../docs/testing.md)).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
