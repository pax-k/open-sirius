# campaign-api

Control-plane CRUD; every change is written with an outbox row in the same transaction. See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and
[Key flows 1](../../ARCHITECTURE.md#1-control-plane--hot-path).

Roadmap: R0.5 (readiness), R0.8 (sessions), R1.1, R3.3 (deals, floors), R4.1 (upload, renditions) ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

Routes come from `campaignRoutes` in [packages/api](../../packages/api/src/index.ts).

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/campaigns` | `{ campaigns }` from the in-memory store (empty at start) |
| POST | `/campaigns` | `201` with the new campaign; `400` on an invalid body; `401` without `Authorization: Bearer dev` |

## Run

From `apps/campaign-api` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -X POST localhost:4010/campaigns -H 'authorization: Bearer dev' -H 'content-type: application/json' \
  -d '{"advertiserId":"adv-1","name":"Spring launch","startsAt":"2027-03-01T00:00:00Z","endsAt":"2027-03-31T23:59:59Z"}'
```

## Mocked

- `/readyz` always reports ready (`MOCK(R0.5)` in `src/app.ts`); real readiness checks the stores this app uses.
- Storage is `InMemoryCampaignStore`, lost on restart, with no outbox row; only campaigns are exposed (`MOCK(R1.1)` in `src/app.ts`).
- Writes need the `packages/auth` dev token (`MOCK(R0.8)` in `src/app.ts`).
