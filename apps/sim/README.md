# sim

Test tooling for local development: mock DSPs, a simulated listener and, later, a load generator.
See [ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps). It is the bidder `rtb-gateway` auctions
against (R3.1: 4 mock DSPs, one slow; deals R3.3; `burl` R3.4) and the simulated listener (R1.10;
load generator R2.7).

Roadmap: R1.10, R2.7, R3.1, R3.3, R3.4 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| POST | `/bid` | An OpenRTB 2.6 `BidResponse`: one 7.5 CPM bid from seat `sim-dsp-1` with a fixed VAST 4.2 ad, echoing the request and first impression IDs |

`bun run listen` (`src/listener.ts`) sends one `GET /vast` to `ad-server` and exits 0 on a 2xx
response, 1 otherwise. It needs `ad-server` running.

## Run

From `apps/sim` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -X POST localhost:4090/bid -H 'content-type: application/json' \
  -d '{"id":"req-1","imp":[{"id":"1","audio":{"mimes":["audio/mpeg"]}}]}'
```

## Mocked

These are simulator simplifications, not production mocks (constitution VII).

- `POST /bid` always bids the same price and ad; no latency, no-bid, timeout, deal or `burl` behaviour yet (`MOCK(R3.1, R3.3, R3.4)` in `src/app.ts`).
- The listener makes one request and fires no beacons (`MOCK(R1.10, R2.7)` in `src/listener.ts`).
