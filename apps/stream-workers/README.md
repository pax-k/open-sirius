# stream-workers

Background worker that consumes `beacons.raw`, dedupes on `(event_id, beacon_type)`, filters
general invalid traffic (GIVT, R1.8; rate-based SIVT is unscheduled), writes `beacons.clean` and
`dlq.*`, updates spend and frequency-cap counters (R2.2) and fires the DSP's `burl` on clean
impressions (R3.4). See [ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and
[Key flows 3](../../ARCHITECTURE.md#3-events).

Roadmap: R0.5 (readiness), R1.8, R2.2, R3.4, R4.3 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/status` | `{ consumed: 0, duplicates: 0, invalid: 0, burlFired: 0, mock: true }` |

## Run

From `apps/stream-workers` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl http://localhost:4004/status
```

## Mocked

- `/readyz` always reports ready (`MOCK(R0.5)` in `src/app.ts`); real readiness checks the stores this app uses.
- The background tick only logs: no Kafka consumer, dedupe, GIVT filter, counters or `burl` calls (`MOCK(R1.8, R2.2, R3.4)` in `src/app.ts`).
- `/status` counters are hard-coded zeros (`MOCK(R1.8, R3.4)`).
