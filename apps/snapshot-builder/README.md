# snapshot-builder

Polls the Postgres outbox, builds the versioned decision index, writes it to MinIO and points
`snapshot:latest` at it. See [ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps),
[Key flows 1](../../ARCHITECTURE.md#1-control-plane--hot-path) and
[ADR 0002](../../docs/adr/0002-snapshots-in-object-storage.md).

Roadmap: R0.5, R1.3, R3.3 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` (always) |
| GET | `/snapshots/latest` | `{ version: 1, path: "snapshots/v1", builtAt, mock: true }` |

## Run

From `apps/snapshot-builder` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl http://localhost:4011/snapshots/latest
```

## Mocked

- `/snapshots/latest` is hard-coded and the background tick only logs: no outbox poll, index build or publish (`MOCK(R1.3)` in `src/app.ts`).
- `/readyz` is always ready (`MOCK(R0.5, R1.3)`).
