# tracker

Beacon intake: checks the token's signature and maximum age (R0.6, R1.7), produces to
`beacons.raw` and replies 204 after the Kafka ack; accepts the listener's IP and user agent from
forwarded headers only from trusted SSAI callers (R4.3). See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and [Key flows 3](../../ARCHITECTURE.md#3-events).

Roadmap: R1.7, R4.3 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/t?b=<beaconType>&tk=<token>` | `204 No Content`; `400 { error }` when `b` is missing |

## Run

From `apps/tracker` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -i 'http://localhost:4002/t?b=impression&tk=mock'
```

## Mocked

- `/readyz` always reports ready (`MOCK(R1.7)` in `src/app.ts`); real readiness waits for the Kafka producer.
- The token is not verified and its age is not checked; `b` is not checked against the beacon types (`MOCK(R1.7)` in `src/app.ts`).
- Beacons are logged to stdout instead of produced to `beacons.raw`, so it never replies 503 (`MOCK(R1.7)`).
