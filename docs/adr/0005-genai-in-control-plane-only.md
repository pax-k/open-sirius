# 0005. GenAI only in the control plane, with propose-then-verify

- **Status:** Accepted. Clarification: the service list below means the request and event paths. "Hot path" is defined in the [constitution](../../.specify/memory/constitution.md#definitions) (`ad-server`, `rtb-gateway`, `tracker`); `stream-workers` and `log-ingest` are covered by Principle I's separate rule. The LLM ban covers all of them.
- **Date:** 2026-12-11

## Context

Onboarding a new data source means mapping its fields onto the canonical schema in `packages/schema`. This is slow, repetitive work, which an LLM is good at drafting. But:
- LLM calls take hundreds of milliseconds to seconds, so they don't fit the hot path's 15 ms budget.
- LLM output can be wrong in plausible ways. A bad mapping silently corrupts reports and billing.
- LLM cost and behavior change with model versions.

## Decision

- **GenAI never runs on the hot path** (`ad-server`, `rtb-gateway`, `tracker`, `stream-workers`). It's used only in control-plane services, starting with `onboarding`.
- **Propose, then verify:**
  1. Profile a sample of the source: types, value distributions, null rates.
  2. The LLM **proposes** a mapping to the canonical schema, with a confidence and a reason for each field.
  3. **Deterministic validators** check it: types, ranges, referential integrity, required fields.
  4. **Evals** score it against a set of known-good mappings.
  5. **A person approves** or edits it in the console.
  6. The approved mapping is versioned in the registry, and only then used for backfill and live sync.
- All LLM calls go through `packages/ai`: a prompt registry, model routing through LiteLLM, spend caps and logged eval scores.
- Changing a model or prompt means re-running the evals before it's used.

## Alternatives considered

| Option | Why not |
|---|---|
| LLM-in-the-loop for ad decisions or targeting | Latency, cost and nondeterminism on the hot path |
| Fully automatic mappings without review | A wrong mapping corrupts money data; the review step is cheap compared to that |
| No AI, hand-written mappings only | Works, but onboarding stays slow, and it's the part of the role this project exists to demonstrate |

## Consequences

- **Easier:** onboarding gets faster while the money path stays deterministic and testable.
- **Harder:** we maintain a set of eval cases and a review UI.
- **Quality is measurable:** mapping accuracy, reviewer edit rate and cost per onboarded source are tracked per model and prompt version.
- **Future uses** follow the same rule, for example audio brand-safety classification or helping write campaign targeting: control plane only, verified before use.
