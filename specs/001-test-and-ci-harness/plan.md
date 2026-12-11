# Implementation Plan: Test and CI harness

**Branch**: `001-test-and-ci-harness` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-test-and-ci-harness/spec.md`

## Summary

R0.1 (roadmap entry R0.1, no dependencies) gives every later entry the gates the constitution names.
A root `bunfig.toml` excludes `**/*.integration.test.ts` from `bun test` and pins the isolated linker;
`bun run test:integration` runs only those files. The Compose file pins every image to an explicit
version and adds healthchecks to `redpanda`, `clickhouse` and `minio`; a unit check enforces both; a
seed integration test probes each `core` service. `packages/testkit` gets a pure golden-comparison
helper, VAST case tables and four byte-exact fixtures captured from today's `packages/vast`. One
GitHub Actions workflow runs five named checks (typecheck, unit, roadmap graph, clean install,
integration) on a Bun version pinned in `package.json`. Research: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript (root `typescript` ^7 peer, `tsc --noEmit`) on Bun 1.4.5, pinned
in the root `package.json` `packageManager` field (local machines on 1.4.1 upgrade).

**Primary Dependencies**: Bun built-ins only (`bun test`, `Bun.YAML`, `Bun.Glob`, `Bun.file`,
`Bun.sql`, `Bun.redis`, `Bun.connect`, `fetch`). Docker Compose v2. GitHub Actions with
`actions/checkout` and `oven-sh/setup-bun` v2, pinned by commit SHA. No new npm dependency;
`packages/testkit` adds `@open-sirius/vast` as a `workspace:*` dependency.

**Storage**: N/A. Fixture files in the repository; no state (Principle III tables unchanged).

**Testing**: `bun:test`. Unit: `compareGolden`, the Compose file check, the probe-coverage check, the
toolchain check. Golden: four VAST cases. Integration: the seed test against `core`.

**Target Platform**: macOS and Linux developer machines; GitHub-hosted `ubuntu-24.04` runners.

**Project Type**: Bun monorepo tooling (test configuration, CI, Compose).

**Performance Goals**: `bun test` stays infrastructure-free and fast (no measurable slowdown from the
new unit checks, which read two local files); `core` healthy within 3 min in CI; whole CI run within
15 min.

**Constraints**:
- **Latency budget:** no per-request code changes; no change to the direct-sold, RTB, beacon or SSAI
  budgets (Principle I).
- **Failure behavior of new dependencies** (Principle VI): GitHub Actions, container registries, the
  `core` services in CI and locally, and the npm registry; table in
  [research.md R9](research.md#r9-failure-behavior-of-new-dependencies-principle-vi). None is called per
  request, so no ARCHITECTURE.md failure-policy row is added.
- Seed probes time out after 3 s each (below the 5 s `bun test` default); `up --wait` after 180 s.
- No credentials in test output or CI logs.

**Scale/Scope**: one bunfig, one workflow, one Compose file edit, ~6 new source/test files, 4 fixture
files, doc updates in 7 files.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: still passes.*

| Principle | Check | Result |
|---|---|---|
| I. Hot Path Stays Hot | No hot-path or per-request code changes; budget statement: no change to any budget | Pass |
| II. Impressions Are the Source of Truth | No spend, cap, billing or event code; no budget enforcement added | Pass (not affected) |
| III. One Writer per Piece of State | No state, topic or producer added; seed probes only read | Pass |
| IV. Pure Core, Thin Apps | No app or pure-package `src` changes. `packages/testkit` stays pure in `src` (`compareGolden` is pure; file reads are in `*.golden.test.ts`). New edge `testkit` → `vast` is package → package, acyclic. Golden fixtures for VAST are added in `packages/testkit` as IV requires | Pass |
| V. Contracts Before Code | The harness API is drafted in [contracts/golden-harness.md](contracts/golden-harness.md) with home `packages/testkit` (row "Anything else"); Design It Twice in research.md R8; a task moves it home. Commands, Compose readiness and CI check names in [contracts/test-commands-and-ci.md](contracts/test-commands-and-ci.md). No existing contract is redefined | Pass |
| VI. Stated Failure Behavior | Every new dependency's slow/down behavior stated (research.md R9, spec Edge Cases); nothing is called per request, so no circuit breaker is needed | Pass |
| VII. Replace Mocks, Never Extend Them | `grep -rnE "MOCK\([^)]*R0\.1[,)]" apps packages scripts infra` finds no markers today; the task re-runs it. No mock behavior is added; probes and checks are tests, not production code. Done only when SC pass against `core` | Pass |
| Technology Constraints | Bun APIs only; Compose services unchanged in kind (no new engine, no ADR needed); isolated linker kept and pinned | Pass |
| Development Workflow | Implements exactly R0.1 and names it first in the spec Input; this entry creates the `bunfig.toml` exclusion and `test:integration` the workflow refers to | Pass |

## Project Structure

### Documentation (this feature)

```text
specs/001-test-and-ci-harness/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── golden-harness.md
│   └── test-commands-and-ci.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
bunfig.toml                                   # new: [test] pathIgnorePatterns, [install] linker
package.json                                  # packageManager pin; test:integration; infra:up --wait
tsconfig.json                                 # include infra/**/*
.gitattributes                                # new: packages/testkit/fixtures/** -text
.env.example                                  # + REDPANDA_CONSOLE_URL
.github/workflows/ci.yml                      # new: five jobs
scripts/toolchain.test.ts                     # new: Bun.version equals the pin
infra/compose/docker-compose.yml              # pinned tags, healthchecks, console depends_on
infra/compose/core-probes.ts                  # new: coreProbes table
infra/compose/compose.test.ts                 # new: unit check of tags, healthchecks, probe coverage
infra/compose/core-services.integration.test.ts  # new: seed integration test
packages/testkit/
├── package.json                              # + "@open-sirius/vast": "workspace:*"
├── fixtures/vast/{no-fill,inline-full,inline-escaping,inline-minimal}.xml   # new
├── src/golden.ts                             # new: compareGolden, formatGoldenMismatch, types
├── src/golden.test.ts                        # new: unit tests of compareGolden
├── src/goldens/vast.ts                       # new: vastGoldenCases
├── src/vast.golden.test.ts                   # new: golden + orphan tests
├── src/index.ts                              # re-export; TSDoc header updated
└── CLAUDE.md                                 # harness now exists
packages/vast/CLAUDE.md                       # goldens live in testkit
docs/testing.md, docs/development.md, docs/capabilities.md, CLAUDE.md   # updated wording
```

**Structure Decision**: tooling at the root and in `infra/compose` (next to the file it checks), the
golden harness in its documented home `packages/testkit`. `infra/compose` holds no workspace: its test
files import only Bun built-ins, so they need no `package.json` under the isolated linker.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R10, including Design It Twice for the harness (R8).
- [data-model.md](data-model.md): in-repo entities; no state.
- [contracts/](contracts/): harness API (home `packages/testkit`); commands, Compose readiness, probe
  table and CI checks.
- [quickstart.md](quickstart.md): validation run for every user story and success criterion.

## Build-right closeout

```text
Principles applied: requirements fit (R0.1 scope only), dependency direction (testkit → vast, no
  cycle; infra tests import no workspace), side effects (I/O only in test files), enforcement
  (Compose, probe-coverage, toolchain and orphan checks turn doc rules into tests), failure semantics
  (probe limits, named errors), security (read-only CI token, SHA-pinned actions, no secrets in logs).
Required changes: none.
Enforcement gap: required status checks need the owner to configure branch protection (manual).
Residual risk: MinIO community images are no longer published upstream; healthcheck commands depend
  on tools inside pinned images (verified during implementation).
```
