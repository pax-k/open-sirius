# onboarding: agent notes

Control-plane app for AI-assisted data onboarding: profile a source, have a model propose a mapping, validate, get a person's approval, backfill ([flow 5](../../ARCHITECTURE.md#5-data-onboarding-the-genai-part)). Routes and what is mocked are in [README.md](README.md); the route contracts are in `packages/api`.

## Rules here

- The only app allowed to call an LLM, and only as propose-then-verify: deterministic validators and a person decide ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md)).
- Imported data never feeds spend, caps or billing; where synced records land is decided in R5.4 ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)).
- Only writer of the mapping registry (versioned, one approval per version) and of backfill and sync jobs ([State and counters](../../ARCHITECTURE.md#state-and-counters)).
- The HTTP contract lives in `packages/api` (`onboardingRoutes`); the canonical schema mappings target lives in `packages/schema`. Change them there first ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Each new dependency (connectors, the model gateway) needs its slow or down behavior stated in its plan ([constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)).
- From R0.8, requests need a Better Auth session checked with `packages/auth`; this app never issues sessions ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).

## Working on it

- Roadmap entries: R0.5 (readiness), R0.8 (sessions), R5.1 (connectors), R5.2 (AI client, evals), R5.3 (proposals, review), R5.4 (backfill, sync) in [ROADMAP.md](../../ROADMAP.md). Markers: `grep -rn "MOCK(" apps/onboarding/src`.
- Tests: `bun test apps/onboarding`, through `app.request(...)`. Model calls need evals with logged scores (R5.2); store and job work adds `*.integration.test.ts` files ([docs/testing.md](../../docs/testing.md)).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
