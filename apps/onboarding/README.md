# onboarding

AI-assisted data onboarding: profiles a new source, has a model propose a mapping to the canonical
schema, validates and scores it, gets a person's approval, then backfills. See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps),
[Key flows 5](../../ARCHITECTURE.md#5-data-onboarding-the-genai-part) and
[ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md).

Roadmap: R0.5 (readiness), R0.8 (sessions), R5.1, R5.2, R5.3, R5.4 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

Routes come from `onboardingRoutes` in [packages/api](../../packages/api/src/index.ts).

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| POST | `/sources/propose` | Body `{ sourceId, csv }` → a fixed `ProposalResult` (3 mappings, `valid: true`, `model: "mock"`); `400` on an invalid body |

## Run

From `apps/onboarding` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl -X POST localhost:4015/sources/propose -H 'content-type: application/json' \
  -d '{"sourceId":"src-1","csv":"show_name,downloads\nDaily,100"}'
```

## Mocked

- `/readyz` always reports ready (`MOCK(R0.5)` in `src/app.ts`); real readiness checks the stores this app uses.
- The proposal is hard-coded: the CSV is not read, and no connector, model, validator or review step runs (`MOCK(R5.1, R5.2, R5.3)` in `src/app.ts`).
- No backfill or sync jobs (R5.4) and no session check yet (R0.8).
