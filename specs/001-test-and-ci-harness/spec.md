# Feature Specification: Test and CI harness

**Feature Branch**: `001-test-and-ci-harness`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.1: Test and CI harness. Every later feature can run the constitution's gates. In: `bunfig.toml` excluding `*.integration.test.ts` from `bun test`, `bun run test:integration`, the golden-fixture harness with VAST fixtures from today's `packages/vast` output (OpenRTB goldens come with R3.1), a seed integration test that checks each `core` service is reachable, pinned Compose image tags and healthchecks for `redpanda`, `clickhouse` and `minio`, CI (GitHub Actions unless decided otherwise) running typecheck, unit and integration tests, `roadmap:graph --check` and a clean-install check for the isolated linker. Before it: the git repository and first commit (manual)"

## Context

The constitution's Development Workflow names four gates every feature must pass (`bun run typecheck`,
`bun test`, `bun run roadmap:graph --check`, and the integration tests a feature touches) and says
R0.1 sets up the test split those gates rely on. Today only unit tests exist, the Compose `core`
profile uses floating image tags and three of its data services have no healthcheck, there are no
golden fixtures, and nothing runs the gates automatically. This entry is tooling only: it adds no
service behavior, no state, no contract between services and no per-request code.

The people served are the contributors and coding agents who build every later roadmap entry, and
the repository owner who reviews their changes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Unit and integration tests run separately (Priority: P1)

A contributor runs the unit tests on a laptop with no containers running and they all pass. When
they write a test that needs Postgres, Valkey, Kafka, ClickHouse or MinIO, they name it
`*.integration.test.ts`; the unit run never picks it up, and a separate integration command runs
only those tests against the local Compose stack.

**Why this priority**: Every later entry (R0.2 onwards) writes integration tests. Without the split,
either the unit gate needs infrastructure or integration tests never run.

**Independent Test**: Add one throwaway unit test and one throwaway integration test; the unit command
runs the first only and the integration command runs the second only.

**Acceptance Scenarios**:

1. **Given** no Compose services are running, **When** the contributor runs the unit test command
   from the repository root, **Then** every unit test runs, no integration test file is loaded, and
   the run passes.
2. **Given** the `core` profile is up, **When** the contributor runs the integration test command,
   **Then** only `*.integration.test.ts` files run and unit tests are not run again.
3. **Given** the repository has at least one integration test, **When** the integration command runs,
   **Then** its exit code is non-zero if any integration test fails.

---

### User Story 2 - A reproducible, health-checked local stack with a seed check (Priority: P1)

A contributor (or CI) starts the `core` profile and can wait until every data service reports
healthy, instead of guessing with sleeps. Every image is pinned to an explicit version, so the stack
that passed yesterday is the stack that starts today. A seed integration test proves each `core`
service is reachable with the credentials in the example environment file, and names the service
that is not.

**Why this priority**: CI integration tests (User Story 4) and every infrastructure entry after this
one depend on a stack that starts the same way each time and can be waited on.

**Independent Test**: Start the `core` profile with "wait for healthy", run the integration command,
and see the seed test pass; stop one service and see the seed test fail naming that service.

**Acceptance Scenarios**:

1. **Given** the Compose file, **When** its images are listed, **Then** no image in any profile uses a
   `latest`, `main-latest` or major-only tag.
2. **Given** the `core` profile is started with "wait for healthy", **When** the command returns
   successfully, **Then** `postgres`, `valkey`, `redpanda`, `clickhouse` and `minio` each passed a
   healthcheck.
3. **Given** the `core` profile is up and the environment comes from the example environment file,
   **When** the seed integration test runs, **Then** it confirms each `core` service is reachable
   (and, where the service has credentials, that they are accepted) and passes.
4. **Given** one `core` service is stopped, **When** the seed integration test runs, **Then** it fails
   within its per-service time limit and its message names the unreachable service and how to start
   the stack.
5. **Given** a new service is added to the `core` profile without a seed probe, **When** the unit tests
   run, **Then** a check fails and names the service that has no probe.

---

### User Story 3 - Golden VAST fixtures pin today's player-facing output (Priority: P2)

A contributor changing `packages/vast` sees a failing golden test if the XML a player receives changes
by even one byte. To change the output on purpose, they edit the fixture file in the same change and
explain why in the review. The harness is ready for OpenRTB goldens (R3.1) without changes.

**Why this priority**: The constitution (Principle IV) requires VAST and OpenRTB output changes to
update golden fixtures; R1.5 is the first entry that changes the VAST output and needs the harness.
It is not P1 because no later R0 entry touches VAST.

**Independent Test**: Run the unit tests and see the golden cases pass; change one character in a
fixture and see exactly that case fail with the position of the first difference.

**Acceptance Scenarios**:

1. **Given** the fixtures captured from today's VAST builder, **When** the unit tests run, **Then** each
   golden case produces output byte-for-byte equal to its fixture.
2. **Given** a fixture differs from the output by one byte, **When** the golden test runs, **Then** it
   fails and reports the case name and the line and column of the first difference.
3. **Given** a fixture file with no matching case, or a case with no fixture file, **When** the unit
   tests run, **Then** a check fails and names the orphan.
4. **Given** a checkout on a machine that converts line endings, **When** the fixtures are checked out,
   **Then** their bytes are unchanged.

---

### User Story 4 - CI runs every gate on every change (Priority: P2)

The owner opens a pull request (or pushes to the main branch) and the hosted CI runs every gate the
constitution names: typecheck, unit tests, the roadmap graph check, a clean install of every workspace
and the integration tests against the `core` profile. A red check names the gate that failed. CI and
local machines use the same pinned Bun version.

**Why this priority**: It turns the gates from a convention into an enforced check, but it needs
User Stories 1 and 2 first.

**Independent Test**: Push a branch with a deliberate typecheck error and see the typecheck job fail
while the others report independently; fix it and see all jobs pass.

**Acceptance Scenarios**:

1. **Given** a pull request, **When** CI runs, **Then** separate, named checks report typecheck, unit
   tests, roadmap graph, clean install and integration tests.
2. **Given** a workspace imports a package it does not declare, **When** CI's clean install and
   typecheck run, **Then** the run fails rather than passing through a hoisted dependency.
3. **Given** the lockfile does not match the workspace manifests, **When** CI installs dependencies,
   **Then** the install fails instead of rewriting the lockfile.
4. **Given** the integration job fails, **When** the owner opens its log, **Then** the Compose service
   logs are included, and the job removed its containers and volumes.
5. **Given** a contributor's local Bun differs from the pinned version, **When** they run the unit
   tests, **Then** a check fails and tells them which version to install.

---

### Edge Cases

- **No Compose stack running when the integration command runs:** the seed test fails within seconds
  with a message that says to run `bun run infra:up`; it never hangs until the global test timeout.
- **A service is slow to start in CI:** "wait for healthy" has an explicit time limit (a few minutes);
  if it is exceeded the job fails and prints the service logs, rather than starting tests against a
  half-ready stack.
- **Image registry unavailable or rate-limited in CI:** the integration job fails at the pull step with
  the registry error; re-running the job is the recovery. No silent fallback to another tag.
- **A pinned image tag is withdrawn upstream:** the pull fails; the fix is a deliberate tag change in
  the Compose file, checked by the same unit check.
- **Hosted CI is down:** nothing merges through CI until it is back; every gate can still be run
  locally with the same commands.
- **Port already taken locally** (another Postgres on 5432): the seed test's credential check fails
  and names the service, so the conflict is visible.
- **Tests run from a subdirectory** (for example inside `apps/console`, which has its own config file):
  the gates are defined as run from the repository root; the docs say so.
- **A fixture saved by an editor with a trailing newline the output does not have:** the golden test
  fails and its message points at the end of the file, so the cause is clear.
- **Integration tests left behind data:** each test owns unique names and cleans up (docs/testing.md);
  the seed test only reads, so it leaves nothing.
- **No integration tests exist in a filtered run:** the integration command fails rather than
  reporting success with zero tests.

## Requirements *(mandatory)*

### Functional Requirements

**Test split**

- **FR-001**: The repository's test configuration MUST exclude every `*.integration.test.ts` file from
  the default unit test command, wherever it sits in the tree.
- **FR-002**: The repository MUST provide `bun run test:integration`, which runs only
  `*.integration.test.ts` files and exits non-zero when any fails or when none are found.
- **FR-003**: The unit test command MUST pass with no Compose service running.
- **FR-004**: The repository's install configuration MUST select the isolated linker explicitly, so
  the linker does not depend on a default that could change.

**Compose `core` profile**

- **FR-005**: Every image in the Compose file, in every profile, MUST name an explicit version tag that
  includes at least a major and minor version (or the vendor's dated release tag); `latest`,
  `main-latest` and major-only tags are not allowed.
- **FR-006**: `redpanda`, `clickhouse` and `minio` MUST have healthchecks (joining `postgres` and
  `valkey`, which already have them), so the `core` profile can be started with "wait until healthy".
- **FR-007**: A unit check MUST read the Compose file and fail, naming the service, when an image tag
  breaks FR-005, when a `core` data service lacks a healthcheck, or when a `core` service has no seed
  probe (FR-009).
- **FR-008**: `redpanda-console` MUST start only after `redpanda` is healthy.

**Seed integration test**

- **FR-009**: A seed integration test MUST check, for each `core` service, that it is reachable at the
  address given by the environment: Postgres accepts the configured credentials and runs a trivial
  query; Valkey answers a ping; Redpanda accepts a Kafka TCP connection and its schema registry and
  HTTP proxy answer; Redpanda Console answers over HTTP; ClickHouse answers its ping and a trivial
  authenticated query; MinIO reports itself live.
- **FR-010**: Each probe MUST have its own time limit shorter than the test runner's per-test timeout,
  and a failure MUST name the service, the address tried and the hint to start the stack. Messages
  MUST NOT print credentials.
- **FR-011**: The seed test MUST read connection settings from the environment using the variable names
  in `.env.example`, and MUST only read (no writes, no created buckets, topics or tables).

**Golden fixtures**

- **FR-012**: `packages/testkit` MUST hold golden VAST fixtures under `fixtures/vast/`, one file per
  case, captured from today's `packages/vast` output without changing that output.
- **FR-013**: The golden cases MUST cover at least: the empty "no fill" document; an InLine ad with
  several impressions, every tracking event and an error URL; an InLine ad whose text and URLs need
  escaping (XML special characters, a CDATA terminator); and an InLine ad with no tracking and no
  error URL.
- **FR-014**: The golden comparison MUST be byte-for-byte and, on mismatch, report the case name and the
  line and column of the first difference.
- **FR-015**: A check MUST fail on a fixture with no case or a case with no fixture.
- **FR-016**: Fixture files MUST be protected from line-ending conversion on checkout.
- **FR-017**: The harness MUST NOT rewrite fixtures automatically; changing a fixture is a deliberate
  edit in the same change as the output change.
- **FR-018**: The harness MUST accept an `openrtb` fixture kind with no change to its interface, so R3.1
  only adds cases and files.
- **FR-019**: Golden tests MUST run as part of the unit test command and need no infrastructure.

**CI**

- **FR-020**: CI MUST run on every pull request and on every push to the default branch.
- **FR-021**: CI MUST report separate named checks for: typecheck, unit tests, roadmap graph check,
  clean install, and integration tests.
- **FR-022**: CI MUST install dependencies from a clean checkout with no restored `node_modules`, and
  MUST fail if the lockfile does not match the manifests.
- **FR-023**: The integration check MUST start the `core` profile, wait until healthy within a time
  limit, run `bun run test:integration`, print Compose logs on failure, and always remove its
  containers and volumes.
- **FR-024**: CI and local development MUST use one Bun version, pinned in one place in the repository;
  a unit check MUST fail when the running Bun differs, naming the pinned version.
- **FR-025**: CI MUST run with read-only repository permissions, pin third-party actions to an
  immutable reference, and set a time limit on every job.
- **FR-026**: CI MUST cancel an in-progress run for the same branch or pull request when a newer commit
  arrives.

**Documentation**

- **FR-027**: docs/testing.md, docs/development.md, the root CLAUDE.md command list, docs/capabilities.md
  (isolated-linker risk) and the `packages/testkit` and `packages/vast` agent notes MUST describe the
  harness as it now exists, and drop the "arrives with R0.1" wording.

### Key Entities

- **Golden case**: a named input to a wire-format builder plus the exact bytes it must produce; one
  case per fixture file; grouped by kind (`vast` now, `openrtb` from R3.1).
- **Seed probe**: one reachability check per `core` Compose service: the service name, the address it
  reads from the environment, what "reachable" means, and its time limit.
- **CI check**: a named job in CI that maps to one constitution gate; the names are what the owner
  marks as required on the default branch.
- **Pinned toolchain**: the single Bun version used locally and in CI.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a machine with no containers running, the unit test command passes, and it loads zero
  `*.integration.test.ts` files.
- **SC-002**: With the `core` profile up, `bun run test:integration` passes; with any one `core` service
  stopped, it fails within 15 seconds and names that service.
- **SC-003**: Starting the `core` profile with "wait until healthy" succeeds from a clean Docker state
  within 3 minutes on a CI runner, and 100% of `core` images are pinned to explicit versions.
- **SC-004**: All four VAST golden cases pass against today's builder; changing any single byte of any
  fixture makes exactly that case fail.
- **SC-005**: On a pull request, CI reports five separately named checks, and the whole run finishes
  within 15 minutes.
- **SC-006**: A pull request that introduces an undeclared workspace import, a lockfile mismatch, a stale
  roadmap graph, a type error, a failing unit test or a failing integration test is reported red by the
  matching check, in each of the six cases.
- **SC-007**: The success criteria above pass against the `core` Compose profile (constitution VII).

## Assumptions

- **Git and GitHub are done.** The manual "before it" step is complete: the repository is on GitHub
  (`pax-k/open-sirius`, private), so CI is GitHub Actions, as the roadmap entry defaults to.
- **Bun version.** The pin is Bun 1.4.5, the latest stable release; the machine that wrote this spec has
  1.4.1 and upgrades. The pin lives in the root `package.json` (the home for dependency versions in the
  root CLAUDE.md "Where each fact lives" table).
- **Linux CI only.** CI runs on GitHub-hosted Linux runners; macOS (the local development platform) is
  not a CI target. Docker and Compose v2 come preinstalled on the runner.
- **Gates run from the repository root.** Running tests from inside a workspace is not a supported way
  to run the gates.
- **Seed test scope.** "Reachable" means the service answers on its host port with the example
  credentials. Creating buckets, topics and tables stays with the entries that first need them (R0.5,
  R0.6, R1.7), per docs/development.md.
- **Variable names.** The seed test reads the existing `.env.example` names (`DATABASE_URL`,
  `VALKEY_URL`, `KAFKA_BROKERS`, `SCHEMA_REGISTRY_URL`, `PANDAPROXY_URL`, `CLICKHOUSE_URL`,
  `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `S3_ENDPOINT`) and adds one, `REDPANDA_CONSOLE_URL`. Later
  entries that own a variable may rename it and update the seed test in the same change.
- **Healthchecks for data services only.** `redpanda-console` is a developer UI; it gets a start
  dependency on a healthy `redpanda` and a seed probe, not a healthcheck of its own.
- **All profiles pinned.** docs/development.md lists floating tags as a known gap across the file, so
  pinning covers `ai` and `stream` too (`ollama`, `litellm`, `caddy`), even though CI starts only `core`.
- **Tags, not digests.** Images are pinned by version tag for readability; digest pinning is deferred.
- **Goldens capture today's output, quirks included** (for example the blank line inside an empty
  `<TrackingEvents>`). Changing the output is the business of the entry that changes the builder (R1.5,
  R3.2), which updates the fixtures.
- **No budgets or state.** No per-request code changes, so no latency budget changes; no state, Kafka
  topic or producer is added, so no State or Kafka table rows.
- **MinIO image.** MinIO's community Docker images stopped being published upstream in late 2025; the pin
  is the last published community release tag. Choosing a replacement is an owner decision (below)
  that needs an ADR, not part of this entry.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| Which Bun version is pinned? | 1.4.5 (latest stable). Local machines on 1.4.1 run `bun upgrade` | Pinning 1.4.1 changes one value in `package.json`; CI follows it |
| Should a local Bun mismatch fail `bun test` or only warn? | Fail, with the version to install | A warning would let local and CI drift silently; the check would print instead of failing |
| Which checks are required before merging? | All five CI checks; the owner sets them as required status checks in GitHub branch protection (a manual account setting, not done by the implementation) | Fewer required checks lets red changes merge |
| Should the harness offer an "update fixtures" mode? | No: fixtures are edited by hand, per docs/testing.md ("never update a fixture just to make a test pass") | An opt-in write mode (an env flag) would be added to the harness and documented in docs/testing.md |
| What replaces the MinIO community image long term? | Pin the last published community release and keep MinIO, per ARCHITECTURE.md | A replacement S3-compatible store needs a new ADR and changes the `core` profile, the seed probe and R0.5 |
| Should CI also run on macOS? | No, Linux only | A macOS job would double CI time and could not run Compose on hosted runners |
