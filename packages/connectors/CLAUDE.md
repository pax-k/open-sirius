# packages/connectors: agent notes

The adapter package for data-onboarding sources: one connector per source that maps its data into the canonical model (an anti-corruption layer), plus field profiling. Exports are in the [src/index.ts](src/index.ts) header.

## Rules here

- Each connector implements the `Connector` interface and translates its source into canonical shapes from `packages/schema`. Source-specific field names stop here ([ARCHITECTURE.md#5-data-onboarding-the-genai-part](../../ARCHITECTURE.md#5-data-onboarding-the-genai-part), [constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Only control-plane code uses it (today `onboarding`). The hot path, `stream-workers` and `log-ingest` never import it ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- Data read through a connector never feeds spend, caps or billing ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)).
- A connector that calls an HTTP API states its timeout and what happens when the source is slow or down ([constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)).
- The naive CSV parser (no quoted fields) is mock behavior. Replace it in R5.1; do not grow it ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).
- No LLM calls here. Proposing a mapping is `packages/ai`'s job ([ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md)).

## Working on it

- Roadmap entry: R5.1 (CSV and one HTTP API connector, profiling) in [ROADMAP.md](../../ROADMAP.md#m5-onboarding-with-ai); R5.4 reads through connectors for backfill and sync. Markers: `grep -rn "MOCK(" packages/connectors/src`.
- Tests: `bun test packages/connectors`. There are none yet. Parse and profile tests are unit tests on inline strings; an HTTP API connector against a live source is a `*.integration.test.ts` ([docs/testing.md](../../docs/testing.md)).
- `onboarding` does not import this package yet; its `/sources/propose` handler returns a fixed proposal until R5.1 to R5.3.
