---

description: "Task list for R0.1 Test and CI harness"
---

# Tasks: Test and CI harness

**Input**: Design documents from `/specs/001-test-and-ci-harness/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. R0.1 is the test harness; its checks are its deliverable (docs/testing.md:
unit, golden, integration). Write each test before or with the code it checks and see it fail first
where that is possible.

**Organization**: by user story (spec.md). All paths are from the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 from spec.md

## Phase 1: Setup

- [ ] T001 Confirm the precondition from ROADMAP.md R0.1: the repository is under git with a first commit
  and the `pax-k/open-sirius` GitHub remote (read-only check: `git log -1`, `git remote -v`); stop and
  report if not
- [ ] T002 Run `grep -rnE "MOCK\([^)]*R0\.1[,)]" apps packages scripts infra` and record the result
  (expected: none) in the PR description; if any marker exists, add a task to remove it before T041
- [ ] T003 In ROADMAP.md set R0.1 **Status** to `in-progress` and **Spec** to `specs/001-test-and-ci-harness/`,
  then run `bun run roadmap:graph`

## Phase 2: Foundational (blocks every story)

- [ ] T004 Upgrade local Bun to 1.4.5 (`bun upgrade`) and add `"packageManager": "bun@1.4.5"` to the root
  `package.json` (research.md R4; data-model.md "Pinned toolchain"); re-run `bun install` and keep
  `bun.lock` unchanged except for what the pin requires
- [ ] T005 Create root `bunfig.toml` with `[install] linker = "isolated"` (research.md R2) and a
  `[test]` section (filled in T008); comment each setting with its reason and a link to docs/testing.md
- [ ] T006 Add `"infra/**/*"` to `include` in `tsconfig.json` so typecheck covers `infra/compose/*.ts`;
  run `bun run typecheck`

**Checkpoint**: `bun install --frozen-lockfile`, `bun run typecheck` and `bun test` pass on Bun 1.4.5.

## Phase 3: User Story 1 - Unit and integration tests run separately (P1) MVP

**Goal**: `bun test` never loads `*.integration.test.ts`; `bun run test:integration` runs only those.

**Independent Test**: quickstart.md step 2, plus a throwaway `*.integration.test.ts` that is skipped by
`bun test` and run by `bun run test:integration`.

- [ ] T007 [P] [US1] Add `scripts/toolchain.test.ts`: read `packageManager` from the root `package.json`
  with `Bun.file`, fail with "installed Bun X, repo pins Y: run `bun upgrade` (or `bun upgrade --version Y`)"
  when `Bun.version` differs (FR-024; contracts/test-commands-and-ci.md)
- [ ] T008 [US1] In `bunfig.toml` add `[test] pathIgnorePatterns = ["**/*.integration.test.ts"]`
  (FR-001; research.md R1); verify with a temporary nested `*.integration.test.ts` that `bun test`
  does not load it, then delete it
- [ ] T009 [US1] Add `"test:integration": "bun test --path-ignore-patterns '**/node_modules/**' .integration.test"`
  to root `package.json` scripts (FR-002); verify it exits non-zero when no integration file exists and
  when one fails (temporary files, deleted after)

**Checkpoint**: US1 acceptance scenarios 1–3 pass.

## Phase 4: User Story 2 - Reproducible, health-checked stack with a seed check (P1)

**Goal**: pinned images, healthchecks, `--wait` start, a seed test per `core` service, a unit check that
keeps it so.

**Independent Test**: quickstart.md steps 3 and 5.

### Tests for User Story 2

- [ ] T010 [P] [US2] Write `infra/compose/compose.test.ts` (unit; reads the Compose file with
  `Bun.YAML.parse`): (a) every image in every profile passes the tag rule in
  contracts/test-commands-and-ci.md ("Compose readiness"), with a failure naming the service and its
  image; include table-driven unit cases for the rule itself (`valkey:8`, `caddy:2`, `pgvector/pgvector:pg17`,
  `x:latest`, an untagged image and `localhost:5000/x` fail; `25.12.5`, `0.8.1-pg17`, `main-v1.80.0-stable`,
  `RELEASE.2025-09-07T16-13-09Z` pass); (b) `postgres`, `valkey`, `redpanda`, `clickhouse`, `minio` have a
  `healthcheck` with `test`, `interval`, `timeout`, `retries`; (c) `redpanda-console.depends_on.redpanda.condition`
  is `service_healthy`; (d) `Object.keys(coreProbes)` equals the set of services whose `profiles`
  include `core` (FR-005, FR-006, FR-007, FR-008; data-model.md "Compose service (checked)" and
  "Seed probe" service-name key). It fails until T012–T014
- [ ] T011 [P] [US2] Write `infra/compose/core-services.integration.test.ts`: one `test` per
  `coreProbes` entry, each calling `probe(process.env, AbortSignal.timeout(PROBE_TIMEOUT_MS))`
  (FR-009, FR-010; data-model.md "Seed probe" 3 s limit)

### Implementation for User Story 2

- [ ] T012 [US2] In `infra/compose/docker-compose.yml` pin every image (research.md R5): choose the newest
  stable tag of `redpanda`, `redpanda-console`, `clickhouse-server`, `valkey` (8.x), `pgvector` (`0.8.x-pg17`),
  `ollama`, `litellm`, `caddy` (2.x); for `minio/minio` use the last published community `RELEASE.*` tag
  (verify on Docker Hub); keep `obs` tags; `docker compose -f infra/compose/docker-compose.yml --profile '*' pull`
  must succeed. Update the file's header comment
- [ ] T013 [US2] Add healthchecks to `redpanda` (`rpk cluster health --exit-when-healthy` or the admin
  `/v1/status/ready`), `clickhouse` (`clickhouse-client --query "SELECT 1"` or `/ping`) and `minio`
  (`mc ready local`), each with `interval`, `timeout`, `retries`, `start_period`; verify each command
  exists in the pinned image by starting `core` (FR-006)
- [ ] T014 [US2] Change `redpanda-console.depends_on` to `{ redpanda: { condition: service_healthy } }` (FR-008)
- [ ] T015 [US2] Implement `infra/compose/core-probes.ts` per contracts/test-commands-and-ci.md
  ("Compose readiness" table): `CoreProbe`, `PROBE_TIMEOUT_MS = 3_000`, `coreProbes` using only Bun
  built-ins (`Bun.sql`, `Bun.redis`, `Bun.connect`, `fetch` with the signal); errors name the service and
  host:port and say "start it with `bun run infra:up`"; strip credentials from every address in messages;
  close every connection in `finally`; read only (FR-009, FR-010, FR-011; data-model.md "Seed probe")
- [ ] T016 [US2] Add `REDPANDA_CONSOLE_URL=http://localhost:8080   # R0.1 (seed test)` to `.env.example`
  and mark the variables the seed test now reads as "R0.1 (seed test), then <entry>" (FR-011)
- [ ] T017 [US2] Change root `infra:up` script to `docker compose -f infra/compose/docker-compose.yml --profile core up -d --wait`
  (contracts/test-commands-and-ci.md "Commands")
- [ ] T018 [US2] Validate against Compose: `bun run infra:up` from `down -v` within 3 minutes;
  `bun run test:integration` passes; stopping each `core` service in turn makes exactly its probe fail
  within 15 s with a credential-free message (SC-002, SC-003; quickstart.md step 3)

**Checkpoint**: US2 acceptance scenarios 1–5 pass; T010 passes.

## Phase 5: User Story 3 - Golden VAST fixtures (P2)

**Goal**: byte-exact VAST goldens in `packages/testkit` with a pure comparison helper ready for OpenRTB.

**Independent Test**: quickstart.md step 4.

### Tests for User Story 3

- [ ] T019 [P] [US3] Write `packages/testkit/src/golden.test.ts`: unit tests for `compareGolden` and
  `formatGoldenMismatch` using the examples in contracts/golden-harness.md (equal, trailing newline,
  second-line difference, empty vs non-empty, snippet shows "⏎") (FR-014; data-model.md "Golden result"
  1-based `line`/`column`)

### Implementation for User Story 3

- [ ] T020 [US3] Move the agreed contract home: implement `packages/testkit/src/golden.ts` exactly as in
  contracts/golden-harness.md (`GoldenCase`, `GoldenKind` including `"openrtb"`, `GOLDEN_EXTENSION`,
  `GoldenResult`, `compareGolden`, `formatGoldenMismatch`); pure, no I/O (FR-014, FR-017, FR-018)
- [ ] T021 [US3] Add `"@open-sirius/vast": "workspace:*"` to `packages/testkit/package.json` and run
  `bun install`; confirm no workspace cycle (`packages/vast` has no dependency on testkit)
- [ ] T022 [US3] Implement `packages/testkit/src/goldens/vast.ts` with `vastGoldenCases`: `no-fill`
  (`undefined`), `inline-full` (sample creative `cr-northwind-30`, two impressions, all five tracking
  events, error URL), `inline-escaping` (`& < > "` in title and ad id, a media URL containing `]]>`),
  `inline-minimal` (one impression, `tracking: {}`, no error URL) (FR-013; data-model.md "Golden case"
  `name` pattern and uniqueness)
- [ ] T023 [US3] Capture fixtures once from today's builder: for each case write
  `buildVast(case.input)` to `packages/testkit/fixtures/vast/<name>.xml` with a one-off `bun -e`
  (not a committed script), with no trailing newline; read each file and confirm it is today's output,
  quirks included (FR-012; data-model.md "Golden fixture")
- [ ] T024 [US3] Add `.gitattributes` with `packages/testkit/fixtures/** -text` (FR-016)
- [ ] T025 [US3] Write `packages/testkit/src/vast.golden.test.ts`: one test per case comparing
  `buildVast(input)` with the fixture bytes (`Bun.file(new URL(...)).text()`) through `compareGolden`,
  failing with `formatGoldenMismatch`; one test listing `fixtures/vast/*.xml` with `Bun.Glob` and checking
  names equal case names and match the `name` pattern (FR-012–FR-015, FR-019)
- [ ] T026 [US3] Re-export the harness and `vastGoldenCases` from `packages/testkit/src/index.ts` and update
  its TSDoc header (purpose, `Pure: yes`, contract home for the golden harness, `Roadmap: R0.1, R3.1`)
- [ ] T027 [US3] Mutation check: change one byte in each fixture in turn and confirm exactly that case fails
  with a line:column; revert (SC-004)

**Checkpoint**: US3 acceptance scenarios 1–4 pass in `bun test`.

## Phase 6: User Story 4 - CI runs every gate (P2)

**Goal**: five named GitHub Actions checks on every PR and push to `main`.

**Independent Test**: quickstart.md step 6.

- [ ] T028 [US4] Look up the current release commit SHAs of `actions/checkout` and `oven-sh/setup-bun` v2
  (record version comments next to each SHA); confirm setup-bun reads `packageManager` from
  `package.json` via `bun-version-file`, otherwise plan a `bun -e` step that outputs the version
  (research.md R4, R7)
- [ ] T029 [US4] Create `.github/workflows/ci.yml` per contracts/test-commands-and-ci.md "CI checks":
  triggers `pull_request` and `push` to `main`; `permissions: contents: read`; `concurrency` per ref with
  `cancel-in-progress: true`; runner `ubuntu-24.04`; jobs `typecheck`, `unit`, `roadmap-graph`,
  `clean-install`, `integration`, each with `timeout-minutes`, checkout, setup-bun, `bun install --frozen-lockfile`,
  no `node_modules` or store cache; job ids exactly as listed, since they become required status checks
  (FR-020–FR-022, FR-024–FR-026; data-model.md "CI check" stable job ids)
- [ ] T030 [US4] In the `integration` job: `cp .env.example .env`;
  `docker compose -f infra/compose/docker-compose.yml --profile core up -d --wait --wait-timeout 180`;
  `bun run test:integration`; `if: failure()` step printing `docker compose … logs --no-color`;
  `if: always()` step `docker compose … --profile '*' down -v` (FR-023)
- [ ] T031 [US4] Open a draft PR and confirm five green checks within 15 minutes (SC-005)
- [ ] T032 [US4] On the draft PR, prove each check goes red with throwaway commits (one at a time, reverted):
  a type error; a failing unit test; a stale roadmap graph; an undeclared workspace import; a manifest change
  without a lockfile update; a broken seed probe address (SC-006; quickstart.md step 6)

**Checkpoint**: US4 acceptance scenarios 1–5 pass.

## Phase 7: Polish and docs

- [ ] T033 [P] Update docs/testing.md: remove the "Today: only unit tests exist" callout; document
  `bun run test:integration` (with `bun run infra:up` waiting until healthy), the golden harness
  (`compareGolden`, case tables, `fixtures/<kind>/`, no update mode, `.gitattributes`), where the seed test
  and Compose check live, "run gates from the repository root", and link to `.github/workflows/ci.yml` (FR-027)
- [ ] T034 [P] Update docs/development.md: Bun prerequisite is the `packageManager` pin; replace the
  "Known gaps in the compose file" paragraph with the pinning and healthcheck rule enforced by
  `infra/compose/compose.test.ts`; add `REDPANDA_CONSOLE_URL` to the Environment table; mention `--wait`
- [ ] T035 [P] Update docs/capabilities.md isolated-linker open-risk row: the clean-install check exists
  (CI job `clean-install`, `linker = "isolated"` in `bunfig.toml`)
- [ ] T036 [P] Update `packages/testkit/CLAUDE.md` (harness and `fixtures/vast/` exist; goldens run with
  `bun test packages/testkit`; reading fixtures only in `*.golden.test.ts`) and `packages/vast/CLAUDE.md`
  (replace "The fixture harness arrives with R0.1" with where its goldens live and how to update them);
  update the `packages/testkit/package.json` description
- [ ] T037 [P] Update the root CLAUDE.md Commands block with `bun run test:integration` and the
  `infra:up` wait note (no other CLAUDE.md change)
- [ ] T038 [P] Update the infrastructure comment header in `infra/compose/docker-compose.yml` (pins, `--wait`,
  where the check lives) and ARCHITECTURE.md only if a sentence there now disagrees (expected: none; the
  `bunfig.toml` line in Repository layout stays)
- [ ] T039 Check State and Kafka tables: R0.1 adds no state, topic or producer, so no rows; note this in
  the PR
- [ ] T040 Run the gates: `bun run typecheck`, `bun test`, `bun run roadmap:graph --check`,
  `bun run infra:up && bun run test:integration` (constitution Development Workflow; SC-007)
- [ ] T041 Re-run `grep -rnE "MOCK\([^)]*R0\.1[,)]" apps packages scripts infra` (expected: no output), run
  `/speckit-converge` until it finds nothing, then set R0.1 **Status** to `done` in ROADMAP.md and run
  `bun run roadmap:graph`

## Dependencies and execution order

- Phase 1 → Phase 2 → stories. US1 (T007–T009) first: US2's integration test needs `test:integration`.
- US2 needs US1. US3 needs only Phase 2 (independent of US1/US2). US4 needs US1, US2 and US3 (CI runs
  all of them).
- Within US2: T010/T011 (tests) → T012–T017 → T018. Within US3: T019 → T020 → T021 → T022 → T023/T024 →
  T025 → T026 → T027. Within US4: T028 → T029 → T030 → T031 → T032.
- Polish (T033–T038) can run in parallel after the stories; T039–T041 last.

## Parallel examples

- US2: T010 and T011 together; after T015, T016 and T017 together.
- US3 can run alongside US2 entirely (different files), e.g. T019–T026 while T012–T018 run.
- Polish: T033–T038 together.

## Implementation strategy

1. MVP = Phase 1, 2 and US1: the test split that every later entry's gates rely on.
2. Add US2 (stack plus seed test), validate against Compose.
3. Add US3 (goldens) in parallel or after.
4. Add US4 (CI) last, then the docs and the gate run.
5. Owner follow-up, not a task: mark the five checks as required in GitHub branch protection.
