# media-worker: agent notes

Pipeline worker: claims transcode jobs, transcodes creatives with ffmpeg, normalizes loudness to EBU R128, writes renditions to MinIO and reports them to `campaign-api`. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Only writer of rendition files in MinIO. Rendition records belong to `campaign-api`: report finished renditions over a `packages/api` route and never write rendition rows or the outbox yourself ([state and counters](../../ARCHITECTURE.md#state-and-counters), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- `campaign-api` produces transcode jobs; this worker updates only the job's processing fields (status, attempts, lock and visibility timeout, result) ([ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)).
- Failure: a failed transcode retries with backoff and ends dead; if `campaign-api` is down when reporting, leave the job unfinished so it retries after its visibility timeout ([flow 6](../../ARCHITECTURE.md#6-creative-upload-and-renditions)).
- Job payloads come from `packages/db` and the report route from `packages/api`; import them ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)). Never import `campaign-api`.
- `POST /jobs/transcode` is a mock with no real counterpart; R4.1 removes it. Don't build on it ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).

## Working on it

- Roadmap: R0.5, R4.1 ([ROADMAP.md](../../ROADMAP.md)). Markers: `grep -rn "MOCK(" apps/media-worker/src`.
- Tests: `bun test apps/media-worker`. Unit tests call `app.request(...)` and `start()`; job claims, MinIO and ffmpeg runs are integration tests ([testing](../../docs/testing.md#kinds-of-test)).
- Standard: [EBU R128](../../docs/domain/standards.md#ebu-r128). Background loops start from `start()`, never on import.
