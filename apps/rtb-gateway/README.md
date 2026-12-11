# rtb-gateway

Sends [OpenRTB 2.6](../../docs/domain/standards.md#openrtb-26) bid requests to DSPs within the
remaining deadline and runs the auction. See [ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and
[Key flows 2](../../ARCHITECTURE.md#2-ad-request).

Roadmap: R3.1, R3.2, R3.3, R3.4, R3.5 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| POST | `/openrtb2/auction` | A hard-coded OpenRTB 2.6 `BidResponse` with one bid, echoing the request `id` |
| POST | `/openrtb2/auction?nobid=1` | `204 No Content` (no bid) |

## Run

From `apps/rtb-gateway` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -s -X POST http://localhost:4001/openrtb2/auction -H 'content-type: application/json' -d '{"id":"req-1","imp":[{"id":"1","audio":{"mimes":["audio/mpeg"]}}]}'
```

## Mocked

- `/readyz` always reports ready (`MOCK(R3.3)` in `src/app.ts`); real readiness waits for the snapshot with deals and floors.
- One fixed bid: no DSP fan-out, deadlines, auction, deals or floors (`MOCK(R3.1, …)` in `src/app.ts`).
- The request body is not validated; only `id` is echoed (`MOCK(R3.1)`).
- The returned `burl` is on `dsp.invalid` and is never fired (R3.4).
