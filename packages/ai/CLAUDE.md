# packages/ai: agent notes

The adapter package for GenAI in the control plane: an LLM client interface, mapping proposals, deterministic validators and evals; from R5.2 a LiteLLM or Ollama client, prompt registry and cost tracking. Exports are in the [src/index.ts](src/index.ts) header.

## Rules here

- Control plane only. Today only `onboarding` may use it; `ad-server`, `rtb-gateway`, `tracker`, `stream-workers` and `log-ingest` never import it ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md)).
- Propose, then verify: a model proposes, deterministic validators and a person decide. A model output never becomes a mapping without `validateMapping` and review ([ARCHITECTURE.md#5-data-onboarding-the-genai-part](../../ARCHITECTURE.md#5-data-onboarding-the-genai-part)).
- Validators and evals stay deterministic and free of I/O, so they are unit-testable without a model.
- The real client states its timeout, its spend cap and what happens when the gateway is slow or down ([constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)).
- `MockLlm` and the heuristic `proposeMapping` are mocks for R5.2 and R5.3. Replace them; do not extend the heuristic ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)). Test doubles go in a `testing` export.
- Target fields come from the canonical model in `packages/schema`, not from strings defined here ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).

## Working on it

- Roadmap entries ([ROADMAP.md](../../ROADMAP.md#m5-onboarding-with-ai)): R5.2 (client, prompt registry, cost tracking, eval harness, `ai` Compose profile), R5.3 (reviewed proposals). Markers: `grep -rn "MOCK(" packages/ai/src`.
- Tests: `bun test packages/ai` runs the proposal, validation and eval unit tests. Calls to a real model are `*.integration.test.ts` on the `ai` profile ([docs/testing.md](../../docs/testing.md)).
- `onboarding` does not import this package yet; it returns a fixed proposal of its own.
