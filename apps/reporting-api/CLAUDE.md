# reporting-api: agent notes

Control-plane app serving delivery, pacing and revenue reports from the ClickHouse rollups ([Data](../../ARCHITECTURE.md#data)). Routes and what is mocked are in [README.md](README.md); the route contracts are in `packages/api`.

## Rules here

- Read-only: it writes no state ([Apps](../../ARCHITECTURE.md#apps)). Reports read rollups, which may briefly overcount late duplicates; that is fine here, but billing numbers come only from `billing`'s ledger ([Data](../../ARCHITECTURE.md#data), [ADR 0009](../../docs/adr/0009-billing-from-deduplicated-events.md)).
- The HTTP contract lives in `packages/api` (`reportingRoutes`, `DeliveryRow`); ClickHouse tables live in `infra/clickhouse/` migrations. Change them there first ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Money in rows is integer micros (`spendMicros`, [ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- ClickHouse down: reports return an error, never stale or made-up numbers ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- Impression to report has a < 2 min budget ([Latency budgets](../../ARCHITECTURE.md#latency-budgets)).
- From R0.8, requests need a Better Auth session checked with `packages/auth`, and advertisers see only their own organizations ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).

## Working on it

- Roadmap entries: R0.5 (readiness), R0.8 (sessions), R1.9 (delivery report), R2.6 (pacing, revenue, CSV export) in [ROADMAP.md](../../ROADMAP.md). Markers: `grep -rn "MOCK(" apps/reporting-api/src`.
- Tests: `bun test apps/reporting-api`, through `app.request(...)`. Rollup queries go in `*.integration.test.ts` files against the `core` profile ([docs/testing.md](../../docs/testing.md)).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
