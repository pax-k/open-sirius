# media-worker

Claims transcode jobs, transcodes creatives to standard renditions with ffmpeg, normalizes loudness
to [EBU R128](../../docs/domain/standards.md#ebu-r128), writes renditions to MinIO and reports
finished renditions to `campaign-api`, which records them with an outbox row. See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps) and
[Key flows 6](../../ARCHITECTURE.md#6-creative-upload-and-renditions).

Roadmap: R0.5, R4.1 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` (always) |
| POST | `/jobs/transcode` | (mock only, removed in R4.1) body `{ creativeId }` → `202 { jobId: "mock-job-1", creativeId }`; `400` if `creativeId` is missing |

## Run

From `apps/media-worker` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -X POST http://localhost:4014/jobs/transcode \
  -H 'content-type: application/json' -d '{"creativeId":"cr-123"}'
```

## Mocked

- `/jobs/transcode` has no real counterpart: `campaign-api` enqueues transcode jobs (`MOCK(R4.1)` in `src/app.ts`).
- The background tick only logs: no job claim, ffmpeg, loudness normalization or MinIO access (`MOCK(R4.1)`).
- `/readyz` is always ready (`MOCK(R0.5, R4.1)`).
