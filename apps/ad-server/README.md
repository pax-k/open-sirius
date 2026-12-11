# ad-server

Hot path: picks an ad for a zone and returns VAST whose tracking URLs carry a signed token
(event_id, issue time, maximum age; for RTB wins also the DSP's `burl`). See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and [Key flows 2](../../ARCHITECTURE.md#2-ad-request).

Roadmap: R1.4, R1.5, R1.6, R2.1, R2.2–R2.4, R3.1 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` (always) |
| GET | `/vast?zone=<id>` | VAST 4.2 XML for one fixed 30 s audio ad; without `zone`, an empty `<VAST version="4.2"/>` (no fill) |

## Run

From `apps/ad-server` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -s 'http://localhost:4000/vast?zone=zone-1'
```

## Mocked

- Every zone gets one hard-coded ad: no snapshot, targeting, caps, leases or RTB call (`MOCK(R1.5, …)` in `src/app.ts`).
- Tracking URLs carry `tk=mock` instead of a signed token (`MOCK(R1.5)` in `src/app.ts`).
- `/readyz` is always ready (`MOCK(R1.4)` in `src/index.ts`).
