# 0008. Spec-driven development with GitHub Spec Kit

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

The scaffold has 15 apps and 17 packages that return dummy data. Taking it from mocks to a
working platform means about 40 features across R0 and five milestones, most of them built with a coding
agent. Without structure, two things go wrong:
- **Drift from the design.** An agent working on one feature doesn't remember the hot-path rules,
  the single-writer table or the failure policy, so each feature quietly bends them.
- **Mocks that grow.** A dummy endpoint gets one more branch "for now" and becomes a second,
  untested implementation.

## Decision

- **Spec Kit** ([github.github.com/spec-kit](https://github.github.com/spec-kit/)), initialized
  at the repo root for Claude (`specify init --here --integration claude`). One Spec Kit project
  for the monorepo, because every milestone cuts across several apps.
- **A constitution** in `.specify/memory/constitution.md` that restates the ARCHITECTURE.md and ADR
  rules as gates for `/speckit-plan` and `/speckit-analyze`.
- **A roadmap** in [ROADMAP.md](../../ROADMAP.md) that breaks each milestone into features with
  permanent IDs. Each feature is one spec under `specs/NNN-name/`, run through specify → plan →
  tasks → analyze → implement → converge.
- **Living specs:** `spec.md` is kept and updated when behavior changes; `plan.md` and `tasks.md`
  are regenerated from it. Durable design stays in ARCHITECTURE.md and the ADRs.
- **Mocks are replaced, never extended.** A feature removes the `// MOCK(Rx.y):` markers (naming the replacing roadmap entry, or `MOCK(Later)`) it replaces,
  test doubles live in a `testing` export or `packages/testkit` (never in production code), and a feature that touches infrastructure is done only
  when it passes against the Compose services it needs.
- **Contracts have one home** (see the constitution's table), with a contract test both sides
  run. When the consumer is outside the repo, golden fixtures and mock DSPs stand in for it.
- **Plans state their constraints:** a feature that changes per-request code states its latency
  budget, and a feature that adds a dependency states its failure behavior (in the spec's edge cases or the plan).
- **Test split:** `bun test` runs unit tests without infrastructure; `*.integration.test.ts` run
  against Compose with `bun run test:integration` (conventions: [docs/testing.md](../testing.md)).

## Alternatives considered

| Option | Why not now |
|---|---|
| Milestone docs and ad-hoc prompts | No gate checks a feature against the design, so drift goes unnoticed |
| One Spec Kit project per app | Features cut across apps; one feature would be split over several spec folders |
| One spec per milestone | Too large for one specify → implement cycle without the agent losing track |
| Community extensions (Epic, Spec Roadmap) | A hand-written roadmap is enough for now; third-party extensions need a code review first |
| Spec-as-source (regenerate code from specs) | Specs aren't precise enough for the hot path; code and tests stay the source |

## Consequences

- **Easier:** each feature starts with the right constraints in context; `/speckit-analyze` flags
  violations before code is written.
- **Harder:** every rule in the constitution must be precise, because the analyzer treats each
  MUST as a blocking issue. A vague rule blocks valid work.
- **Branches:** Spec Kit's branch-per-feature flow needs git and the optional `git` extension. At
  acceptance the repository wasn't under git. Creating the repository and its first commit is a
  manual step before [R0.1](../../ROADMAP.md#r0-foundations); R0.1 then sets up CI.
- **Revisit** if the roadmap outgrows a single file, or if specs and ARCHITECTURE.md start
  disagreeing often.
