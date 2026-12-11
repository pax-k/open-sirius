# billing

Daily close per account time zone: after local midnight plus a grace period at least as long as
the token's maximum age, recomputes the day from deduplicated raw clean events (grouped by
`(event_id, beacon_type)`) and appends it to a Postgres ledger. Later corrections are adjustment
entries on a later day ([ADR 0009](../../docs/adr/0009-billing-from-deduplicated-events.md)). See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and
[Key flows 4](../../ARCHITECTURE.md#4-pacing-and-billing).

Roadmap: R0.5, R2.5 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` (always) |
| POST | `/close?date=YYYY-MM-DD` | `202 { date, status: "mock-closed", ledgerEntries: 0 }`; `400 { error }` if `date` is missing |

## Run

From `apps/billing` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -X POST "http://localhost:4013/close?date=2026-12-10"
```

## Mocked

- `/close` echoes the date (format not validated); nothing reads ClickHouse or writes the ledger (`MOCK(R2.5)` in `src/app.ts`).
- The schedule is a flat 24 h timer that only logs, with no per-time-zone close (`MOCK(R2.5)`).
- `/readyz` is always ready (`MOCK(R0.5)`).
