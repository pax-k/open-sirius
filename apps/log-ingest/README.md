# log-ingest

Background worker that turns CDN and podcast download logs into impressions in `beacons.raw`,
using [IAB Podcast Measurement 2.x](../../docs/domain/standards.md#iab-podcast-measurement-2x) rules.
See [ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and [Key flows 3](../../ARCHITECTURE.md#3-events).
Open: how a download maps to a line item and an `event_id` is decided by the R4.4 ADR.

Roadmap: R0.5 (readiness), R4.4 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/status` | `{ lastRunAt: null, filesProcessed: 0, mock: true }` |

## Run

From `apps/log-ingest` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl http://localhost:4003/status
```

## Mocked

- `/readyz` always reports ready (`MOCK(R0.5)` in `src/app.ts`); real readiness checks the stores this app uses.
- The background tick only logs: no MinIO reads, no IAB rules, no Kafka produce (`MOCK(R4.4)` in `src/app.ts`).
- `/status` is hard-coded (`MOCK(R4.4)`).
