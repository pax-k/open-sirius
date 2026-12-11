# pacing-controller

Compares each line item's spend to its plan and writes a throttle probability to Valkey
`pace:{li}`, using `packages/pacing`. See [ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and
[Key flows 4](../../ARCHITECTURE.md#4-pacing-and-billing).

Roadmap: R0.5, R2.3 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` (always) |
| GET | `/throttles` | `{ throttles: { "<lineItemId>": 0..1 }, mock: true }` for three sample line items |

## Run

From `apps/pacing-controller` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl http://localhost:4012/throttles
```

## Mocked

- `/throttles` is hard-coded and the background tick only logs: no spend read, no controller run, no `pace:{li}` write (`MOCK(R2.3)` in `src/app.ts`).
- `/readyz` is always ready (`MOCK(R0.5)`).
