# reporting-api

Delivery, pacing and revenue reports from the ClickHouse rollups. See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and [Data](../../ARCHITECTURE.md#data).

Roadmap: R0.5 (readiness), R0.8 (sessions), R1.9 (delivery), R2.6 (pacing, revenue, CSV export) ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

Routes come from `reportingRoutes` in [packages/api](../../packages/api/src/index.ts).

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/reports/delivery?from=&to=` | `{ rows }` with 3 hard-coded `DeliveryRow`s; `from` and `to` are ignored |

## Run

From `apps/reporting-api` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl 'localhost:4016/reports/delivery?from=2027-01-01&to=2027-01-02'
```

## Mocked

- `/readyz` always reports ready (`MOCK(R0.5)` in `src/app.ts`); real readiness checks the stores this app uses.
- Three fixed rows instead of ClickHouse rollup queries (`MOCK(R1.9)` in `src/app.ts`).
- No pacing or revenue reports or exports (R2.6), and no session check yet (R0.8).
