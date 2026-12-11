---

description: "Task list for R0.7 Observability baseline"
---

# Tasks: Observability baseline

**Input**: Design documents from `/specs/007-observability-baseline/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required (docs/testing.md; constitution V and VII). Unit tests in `packages/obs` check
telemetry through `@open-sirius/obs/testing`; app tests check budget recording; a contract test covers
the trace carrier; a unit check covers alert files; the live-SigNoz suite (`bun run test:obs`) covers
the CLI against the `obs` profile. Write each test with or before the code it checks and see it fail
first where possible.

**Organization**: by user story (spec.md). All paths are from the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US5 from spec.md

## Phase 1: Setup

- [ ] T001 Confirm R0.1 is done (read-only): root `bunfig.toml` excludes `**/*.integration.test.ts`,
  `bun run test:integration` exists, `package.json` pins Bun in `packageManager`; stop and report if not
- [ ] T002 Run `grep -rnE "MOCK\([^)]*R0\.7[,)]" apps packages scripts infra docs` and record the hits
  (expected: `packages/obs/src/index.ts` header; docs/observability.md "Today" banner mentions it) in
  the PR description; T053 removes them
- [ ] T003 In ROADMAP.md set R0.7 **Status** to `in-progress` and **Spec** to
  `specs/007-observability-baseline/`, then run `bun run roadmap:graph`
- [ ] T004 Add the packages and versions of research.md R1 to the root `package.json` catalog; in
  `packages/obs/package.json` declare them (`catalog:`), `@open-sirius/deadline` (`workspace:*`), and
  the exports `"."` and `"./testing": "./src/testing.ts"`; in the root `package.json` add
  `"@open-sirius/obs": "workspace:*"` to `devDependencies` (plan.md Primary Dependencies); run
  `bun install` and `bun run typecheck`
- [ ] T005 Re-verify the OTel-on-Bun harness on the pinned Bun (research.md R2), in a scratch
  directory outside the repository: ALS context across `await`/`setTimeout`, a child span parented
  under the `@hono/otel` SERVER span, span name `GET /a/:id` with `routePath(c, -1)` on Hono 5,
  `propagation.inject` producing a valid `traceparent`, and a `BatchSpanProcessor` POSTing OTLP/proto
  to a `Bun.serve` receiver; record the result in the PR description and stop if any differs from
  research.md

## Phase 2: Foundational (blocks every story)

- [ ] T006 [P] Create `packages/obs/src/conventions.ts` with `PUBLIC_INGRESS_SERVICES`, `REDACTED`,
  `REDACTED_KEYS` and the span and metric name helpers from contracts/telemetry-conventions.md; add
  `packages/obs/src/conventions.test.ts` asserting `PUBLIC_INGRESS_SERVICES` equals the constitution's
  hot path (`ad-server`, `rtb-gateway`, `tracker`)
- [ ] T007 [P] Write `packages/obs/src/config.test.ts` (table-driven over env maps), then implement
  `packages/obs/src/config.ts`: a pure `telemetryConfig(service, env)` returning the config and a list
  of warnings, per data-model.md TelemetryConfig.service, .version, .environment, .enabled, .endpoint,
  .sampler, .ratio and .trustInboundTraceparent (invalid sampler, ratio outside [0, 1], bad endpoint →
  one warning each and the default; `OTEL_SERVICE_NAME` ignored)
- [ ] T008 [P] Write `packages/obs/src/sampler.test.ts`, then implement `packages/obs/src/sampler.ts`
  `buildSampler(config)` per research.md R4 and the conventions contract "Sampling" table: local
  default keeps everything; non-local default keeps 0.5–1.5% of 100,000 random root trace IDs (SC-006);
  at a public ingress service without trust, a sampled remote parent at ratio 0 is dropped (0% bypass);
  with trust or at an internal service it is kept; unsampled remote parents are respected internally
- [ ] T009 [P] Write `packages/obs/src/redact.test.ts`, then implement `packages/obs/src/redact.ts`: key
  redaction (case-insensitive, nested objects and arrays at any depth), the `tk=` string pattern, and
  attribute-map redaction, per contracts/telemetry-conventions.md "Redaction" and data-model.md
  Redaction key set
- [ ] T010 Write `packages/obs/src/export.test.ts`, then implement `packages/obs/src/export.ts`:
  `RedactingSpanExporter` and `RedactingLogExporter` (rewrite attributes, event attributes including
  `exception.message`/`exception.stacktrace`, log bodies) and a failure wrapper that logs
  `telemetry export failed` with signal and reason at most once per signal per 60 s (injected clock
  in the test) and reports the failure to the SDK so the batch is dropped (research.md R8, R9)
- [ ] T011 Implement `packages/obs/src/telemetry.ts` (research.md R1, R9): idempotent init from
  `telemetryConfig()` following the data-model.md TelemetryConfig lifecycle (first call wins; logs its
  warnings once), Resource attributes per
  contracts/telemetry-conventions.md "Resource", `TracerProvider`/`MeterProvider`/`LoggerProvider` with
  the batch and reader options of the conventions contract "Export", OTLP/HTTP proto exporters wrapped
  by T010, `AsyncLocalStorageContextManager`, `W3CTraceContextPropagator` only (no baggage), global
  registration, a no-op path when disabled (nothing constructed, no connection), and
  `shutdownTelemetry(timeoutMs = 5000)` (`forceFlush({ timeoutMillis })` then `shutdown()`, idempotent)
- [ ] T012 Implement `packages/obs/src/testing.ts` `useInMemoryTelemetry()` per contracts/obs-api.md
  "`@open-sirius/obs/testing`": real providers with in-memory exporters behind the same redaction,
  sampler and propagator; synchronous processors; manual metric reader; `reset()` and `uninstall()`
  (uses `trace.disable()`, `metrics.disable()`, `logs.disable()`, `propagation.disable()`)
- [ ] T013 Create `scripts/test-setup.ts` (`process.env.OTEL_SDK_DISABLED ??= "true"`) and add
  `preload = ["./scripts/test-setup.ts"]` to the `[test]` section of the root `bunfig.toml`, with a
  comment linking docs/testing.md (research.md R16); keep R0.1's `pathIgnorePatterns` unchanged
- [ ] T014 Add `packages/obs/src/telemetry.test.ts`: (a) with telemetry enabled against a `Bun.serve`
  OTLP receiver on port 0, a span, a log record and a histogram arrive as protobuf POSTs on
  `/v1/traces`, `/v1/logs`, `/v1/metrics` after `shutdownTelemetry()`; (b) with
  `OTEL_SDK_DISABLED=true`, initialising and using every helper opens no connection to the configured
  endpoint (SC-009); (c) a second init in the same process keeps the first service name; (d) every
  exported signal carries `service.name`, `service.version`, `deployment.environment.name` and
  `deployment.environment` with the values of the conventions contract "Resource" (FR-003)

**Checkpoint**: `bun run typecheck` and `bun test` pass; telemetry can be initialised, observed in
memory and exported to a loopback receiver.

## Phase 3: User Story 1 - Measure each latency budget (P1) MVP

**Goal**: a budget catalog checked against ARCHITECTURE.md, histograms recorded on `ad-server` `/vast`
and `tracker` `/t`, a `budgets` CLI command and a benchmark proving the overhead.

**Independent Test**: spec.md US1; quickstart.md steps 1, 2 and 6.

### Tests for User Story 1

- [ ] T015 [P] [US1] Write `packages/obs/src/budgets.test.ts`: (a) read ARCHITECTURE.md with `Bun.file`,
  parse the `## Latency budgets` table's `Path` column and assert it equals the set of
  `BUDGETS[*].row` (data-model.md Budget.row), failing with the missing row; (b) data-model.md
  Budget.boundaries ascending and containing Budget.thresholdSeconds when not null; Budget.metric is
  `sirius.budget.<id>.duration`; (c) `measureBudget(id)` on a Hono route records one observation per
  request with `outcome` `ok`, `client_error`, `server_error` (thrown too) via `useInMemoryTelemetry()`,
  and the exported histogram's bucket boundaries equal the catalog's
- [ ] T016 [P] [US1] Extend `apps/ad-server/src/app.test.ts`: with `useInMemoryTelemetry()`, `GET /vast`
  (with and without `zone`) records one `sirius.budget.direct_sold_decision.duration` observation each;
  existing assertions unchanged
- [ ] T017 [P] [US1] Extend `apps/tracker/src/app.test.ts`: `GET /t?b=impression` records one
  `sirius.budget.beacon.duration` observation with `outcome=ok`; `GET /t` without `b` records
  `client_error`

### Implementation for User Story 1

- [ ] T018 [US1] Implement `packages/obs/src/budgets.ts`: `BUDGETS` exactly as
  contracts/telemetry-conventions.md "Budget catalog", with fields per data-model.md Budget.id,
  Budget.row, Budget.metric, Budget.unit, Budget.thresholdSeconds, Budget.boundaries and
  Budget.recordedBy, and the observation attribute per data-model.md Budget observation.outcome; histograms created lazily on the global meter
  with `advice.explicitBucketBoundaries`; check in T015 that SDK 3.x honors the advice, otherwise
  register one View per budget in `telemetry.ts` and `testing.ts`; `measureBudget(id)` (times
  `await next()`, outcome from `c.res.status` or a thrown error) and `recordBudget(id, seconds, attrs)`
- [ ] T019 [US1] In `apps/ad-server/src/app.ts` add `measureBudget("direct_sold_decision")` to
  `GET /vast`; in `apps/tracker/src/app.ts` add `measureBudget("beacon")` to `GET /t`; T016 and T017 pass
- [ ] T020 [US1] Create `apps/ad-server/bench/telemetry-overhead.ts` per research.md R19 (self-spawning
  off/on runs, 2,000 warm-up, 20,000 measured in-process `app.request("/vast?zone=z")`, closed-port
  endpoint, stdout to `/dev/null`, exit non-zero when the p99 difference exceeds 0.5 ms); add
  `"bench:obs": "bun apps/ad-server/bench/telemetry-overhead.ts"` to the root `package.json`; run it and
  record p50/p99 for both modes in the PR description (SC-003)
- [ ] T021 [US1] Add the `budgets [service] [--since 30m]` command to `scripts/signoz.ts` per
  contracts/signoz-cli-and-alerts.md, importing `BUDGETS` from `@open-sirius/obs`; build the v5 metrics
  query (p99 per `service.name`), dry-run it against a live SigNoz with
  `/api/v5/query_range/preview?verbose=false`, and fix the query fields until valid (research.md R14)

**Checkpoint**: US1 scenarios 1–5 pass in `bun test` and the benchmark; scenario 6 passes against the
`obs` profile (quickstart.md step 6).

## Phase 4: User Story 2 - See errors and follow one request across services (P1)

**Goal**: SERVER spans by route, one exception per failure, traced fetch with deadline, Kafka/Worker
carriers, correlated logs, no baggage.

**Independent Test**: spec.md US2; quickstart.md step 1.

### Tests for User Story 2

- [ ] T022 [P] [US2] Write `packages/obs/src/http.test.ts` using `createService()` and
  `useInMemoryTelemetry()`: span name `GET /items/:id` and `http.route` for `/items/42?tk=secret`, no
  query in `url.full`; no span for `/healthz` and `/readyz`; 400/404 not ERROR, 500 and thrown ERROR; an
  unmatched route named with the catch-all pattern; a thrown error still answers
  `500 Internal Server Error`; an `HTTPException(403)` answers its own response; the access log line is
  written for sampled requests and 5xx only (ratio 0 sampler, unsampled 200 → no line), while
  `http.server.request.duration` still records that unsampled request (FR-021)
- [ ] T023 [P] [US2] Write `packages/obs/src/spans.test.ts`: `withSpan` nests under the active span,
  ends on success and throw, sets ERROR and records `exception.type`/`.message`/`.stacktrace` on throw,
  rethrows; exactly one `exception` event per trace when (a) a `withSpan` step throws and escapes the
  handler, (b) the handler itself throws, (c) the error is caught and passed to `recordError()` (SC-005);
  `currentTraceIds()` matches the active span
- [ ] T024 [P] [US2] Write `packages/obs/src/fetch.test.ts` against a `Bun.serve` on port 0: CLIENT span;
  the server receives a `traceparent` naming the client span; with `Deadline.in(100)` it receives
  `x-deadline-ms` ≤ 100 and a slow handler is aborted at `min(timeoutMs, remaining − margin)` with
  `TimeoutError`; with no time left nothing is sent and the span records the timeout; 5xx and a refused
  connection are ERROR, 404 is not; an inbound `baggage` header on the parent request is not forwarded
- [ ] T025 [P] [US2] Write `packages/obs/src/trace-carrier.contract.test.ts` exporting
  `traceCarrierContract(inject, extract)` per contracts/obs-api.md (round trip with string, `Uint8Array`
  and array values per data-model.md Trace carrier; malformed `traceparent` → new root; no `baggage`
  key written), and run it against `injectTraceContext`/`extractTraceContext`; add
  `packages/obs/src/carrier.test.ts`: `withConsumerSpan` is a child of `withProducerSpan` in the same
  trace, names `send <topic>` / `process <topic>`, messaging attributes, and a carrier passed to a Bun
  `Worker` continues the trace there
- [ ] T026 [P] [US2] Write `packages/obs/src/logger.test.ts`: inside a span the stdout JSON line (capture
  `console.log`/`console.error`) and the emitted log record carry the same `trace_id`/`span_id`;
  outside a span neither has them; severity mapping per research.md R7; fields and message redacted
  per data-model.md Log record

### Implementation for User Story 2

- [ ] T027 [US2] Implement `packages/obs/src/spans.ts`: `withSpan`, `recordError`, the module-level
  `WeakSet` of recorded errors, `currentTraceIds` (research.md R6), so that data-model.md Span.status and
  Span.events hold (ERROR rules; at most one `exception` event per failure per trace)
- [ ] T028 [US2] Implement `packages/obs/src/http.ts` and use it in `createService()` in
  `packages/obs/src/index.ts`: telemetry init, then the `@hono/otel` middleware with `getRoute`,
  `spanNameFactory`, `getUrlFull` (research.md R3; data-model.md Span.name and Span.attributes) behind a `/healthz`/`/readyz` skip, the access log
  (sampled or ≥ 500), the health routes, and `app.onError` per research.md R6; confirm with T023 that
  clearing `c.error` for recorded errors leaves one exception event, else apply the R6 fallback and
  note it in research.md
- [ ] T029 [US2] Implement `packages/obs/src/fetch.ts` `tracedFetch()` per contracts/obs-api.md, using
  `Deadline`, `DEADLINE_HEADER` and `TimeoutError` from `@open-sirius/deadline`; T024 passes
- [ ] T030 [US2] Implement `packages/obs/src/carrier.ts` (`injectTraceContext`, `extractTraceContext`,
  `withProducerSpan`, `withConsumerSpan`) per research.md R5, with keys and value handling per
  data-model.md Trace carrier.traceparent and Trace carrier.tracestate; T025 passes
- [ ] T031 [US2] Change `logger()` in `packages/obs/src/index.ts` per data-model.md Log record (stdout
  fields and exported severity, body, attributes, trace context): redact, add `trace_id`/`span_id`,
  emit through `logs.getLogger(service).emit()`; keep the `Logger` interface and stdout format; T026 passes
- [ ] T032 [US2] Export the new API from `packages/obs/src/index.ts` per contracts/obs-api.md (OTel types
  re-exported so apps never import `@opentelemetry/*`); add a test in `packages/obs/src/http.test.ts`
  or a new `exports.test.ts` that the export list matches the contract

**Checkpoint**: US2 scenarios 1–8 pass in `bun test`.

## Phase 5: User Story 3 - An agent traces its own change (P2)

**Goal**: the CLI is proven against a live SigNoz; the default integration run stays `core`-only.

**Independent Test**: spec.md US3; quickstart.md steps 3–5.

- [ ] T033 [US3] Add `"test:obs": "OBS_INTEGRATION=1 bun test --path-ignore-patterns '**/node_modules/**' .obs.integration.test"`
  to the root `package.json` (contracts/signoz-cli-and-alerts.md)
- [ ] T034 [US3] Write `scripts/signoz.obs.integration.test.ts` per research.md R15 and
  contracts/signoz-cli-and-alerts.md: `describe.skipIf(!process.env.OBS_INTEGRATION)`; a preflight that
  fails within 15 s naming the missing piece (`SIGNOZ_API_KEY` unset, SigNoz health unreachable, OTLP
  port refusing → "sign up the first admin") and pointing to docs/observability.md; set
  `OTEL_SDK_DISABLED=false` before `createService("obs-it-<random>")`; send a request with a known
  `traceparent` through a route with a `withSpan` step that throws, a log line and a
  `measureBudget("direct_sold_decision")`; `shutdownTelemetry()`; then run each CLI command
  (`services`, `slow`, `errors`, `p99`, `trace`, `logs`, `budgets`) as a `bun scripts/signoz.ts`
  subprocess, polling up to 90 s, asserting the known service, span names, ERROR, the log's
  `trace_id`, and a `direct_sold_decision` line, failing with the command name
- [ ] T035 [US3] With the `obs` profile up and a viewer key, run `bun run test:obs`; fix any request or
  response field in `scripts/signoz.ts` that differs from SigNoz v0.154.0 (the CLI's first live run),
  keeping its commands and output format
- [ ] T036 [US3] Run `bun run infra:up && bun run test:integration` without `obs` and confirm the
  `*.obs.integration.test.ts` suites are reported as skipped and the run passes (US3 scenario 5); run
  `bun run test:obs` with the ingester stopped and with the key unset and confirm each fails within 15 s

**Checkpoint**: US3 scenarios 1–5 pass (quickstart.md steps 3–5).

## Phase 6: User Story 4 - Telemetry is safe outside a laptop (P2)

**Goal**: end-to-end checks of sampling at ingress, redaction, collector-down behavior and shutdown.

**Independent Test**: spec.md US4; quickstart.md steps 1 and 8.

- [ ] T037 [P] [US4] Add to `packages/obs/src/http.test.ts`: a service created as `tracker` with ratio 0
  and a sampled `traceparent` exports no span, with `OBS_TRUST_INBOUND_TRACEPARENT=1` it exports one;
  a service created as `campaign-api` with the same header exports one (spec US4 scenario 2)
- [ ] T038 [P] [US4] Add `packages/obs/src/redaction.e2e.test.ts`: plant a token (`tk=planted`), a
  listener ID, an IP and an IFA in a request query, span attributes, nested log fields and an exception
  message; assert none of the planted values appears in `spans()`, `logs()` or captured stdout (SC-007)
- [ ] T039 [P] [US4] Add to `packages/obs/src/telemetry.test.ts`: exporting to a closed port, 500
  requests through a `createService()` app all answer with their usual status, `app.request` never
  waits on export (each under 50 ms), and at most one `telemetry export failed` warning per signal is
  logged within a 60 s window of the injected clock (SC-004 at unit level)
- [ ] T040 [US4] Implement shutdown in `serve()` in `packages/obs/src/index.ts` (SIGTERM/SIGINT:
  `server.stop()`, `shutdownTelemetry(5000)`, exit 0) and add the same to `apps/console/src/index.ts`
  for its own `Bun.serve`; add `packages/obs/src/shutdown.test.ts` spawning a small fixture service
  with `Bun.spawn`, sending SIGTERM, and asserting buffered spans reach a loopback receiver and the
  process exits within 6 s (spec US4 scenario 6)
- [ ] T041 [US4] Run quickstart.md step 8 by hand (collector stopped 5 min under load) and record the
  warning counts in the PR description (SC-004)

**Checkpoint**: US4 scenarios 1–7 pass.

## Phase 7: User Story 5 - Alerts as a repeatable pattern (P3)

**Goal**: one alert rule file, validated, applied idempotently with an editor key.

**Independent Test**: spec.md US5; quickstart.md step 7.

- [ ] T042 [US5] On a live SigNoz, create the rule of contracts/signoz-cli-and-alerts.md "The first rule"
  in the UI, read it back through the rules API (confirm the path and payload for v0.154.0, research.md
  R14), and save it, without IDs or timestamps, as
  `infra/compose/signoz/alerts/ad-server-direct-sold-p99.json`
- [ ] T043 [P] [US5] Write `infra/compose/signoz/alerts.test.ts` per contracts/signoz-cli-and-alerts.md
  "Alert rule files" and data-model.md Alert rule file (name equals file name; one metric from
  `BUDGETS`; threshold equals the budget's threshold after unit conversion); include an invalid-file
  case built in memory
- [ ] T044 [US5] Add `apply-alerts [--dry-run]` to `scripts/signoz.ts`: refuse with exit 2 when
  `SIGNOZ_EDITOR_API_KEY` is unset (even if `SIGNOZ_API_KEY` is set), validate files per data-model.md
  Alert rule file (name, metric, threshold; a function shared with T043), match rules by name per its
  state `file only → applied`, list rules, create or update by name, print one line per rule
- [ ] T045 [US5] Extend `scripts/signoz.obs.integration.test.ts`: when `SIGNOZ_EDITOR_API_KEY` is set,
  run `apply-alerts` twice and assert the rule exists exactly once and matches the file; when unset,
  assert the command exits 2; run `bun run test:obs` (SC-008)

**Checkpoint**: US5 scenarios 1–3 pass.

## Phase 8: Polish and cross-cutting

- [ ] T046 Move the agreed contracts to their homes: contracts/obs-api.md as TSDoc on the exports of
  `packages/obs/src/index.ts` and `packages/obs/src/testing.ts`; contracts/telemetry-conventions.md into
  `packages/obs/src/conventions.ts` (constants) and the `packages/obs/src/index.ts` header (tables);
  contracts/signoz-cli-and-alerts.md into the `scripts/signoz.ts` header; docs link to those homes
- [ ] T047 [P] Update the `packages/obs/src/index.ts` header: remove the `MOCK(R0.7)` paragraph, list
  exports, set "Roadmap: R0.5, R0.7 (done), R1.7"; update the `description` in
  `packages/obs/package.json`
- [ ] T048 [P] Update `packages/obs/CLAUDE.md`: OTel now exists; rules for `withSpan`/`recordError`
  (exception once, never `app.onError` in apps), `tracedFetch` for every outbound call, budgets via
  `BUDGETS`, `useInMemoryTelemetry()` in tests, `bun run test:obs` and `bun run bench:obs`; drop "the
  mock that R0.7 replaces"
- [ ] T049 [P] Update docs/observability.md: remove the "Today" banner; add `budgets`, `apply-alerts`
  (editor key, `SIGNOZ_EDITOR_API_KEY`), `bun run test:obs`, the access-log rule and the redaction rule;
  link to the conventions in `packages/obs` instead of copying tables
- [ ] T050 [P] Update docs/testing.md: the live-SigNoz kind (`*.obs.integration.test.ts`,
  `bun run test:obs`, skipped in `test:integration`), telemetry off in tests and
  `useInMemoryTelemetry()`, and `bun run bench:obs` in the latency row
- [ ] T051 [P] Update ARCHITECTURE.md: add the failure-policy row of research.md R17 (SigNoz / OTLP
  collector); in Observability link the budget catalog and conventions to `packages/obs` and mention the
  alert files folder; confirm no State or Kafka topics row is needed (spec Assumptions) and say so in
  the PR description
- [ ] T052 [P] Update docs/development.md and `.env.example`: R0.7 variables are now read
  (`OTEL_RESOURCE_ATTRIBUTES`, `GIT_SHA`, `SIGNOZ_EDITOR_API_KEY` added; `OTEL_SDK_DISABLED` set by the
  test preload), commands `test:obs` and `bench:obs`; add both commands to the root CLAUDE.md command list
- [ ] T053 Remove every `MOCK(R0.7)` marker; re-run
  `grep -rnE "MOCK\([^)]*R0\.7[,)]" apps packages scripts infra docs` and confirm no output
- [ ] T054 [P] Update docs/capabilities.md: observability features and limits (sampling, budgets
  recorded today, alert pattern, no CI for `obs`); in the two R0.7 risk rows note the verification date
  on the pinned Bun and that `bun run test:obs` needs the manual first sign-up
- [ ] T055 [P] Update `infra/compose/signoz/README.md`: a row for `alerts/` (ours, not vendored; applied
  with `bun run signoz apply-alerts`); update the "Endpoints"/notes of `apps/ad-server/README.md` and
  `apps/tracker/README.md` only if they describe logging or telemetry (endpoints are unchanged)
- [ ] T056 Run the gates: `bun run typecheck`, `bun test`, `bun run roadmap:graph --check`,
  `bun run infra:up && bun run test:integration`, `bun run infra:obs && bun run test:obs`,
  `bun run bench:obs`; then the whole of quickstart.md (SC-010)
- [ ] T057 After `/speckit-converge` finds nothing left, set R0.7 **Status** to `done` in ROADMAP.md and
  run `bun run roadmap:graph`

## Dependencies and execution order

- **Setup (T001–T005)** first; T005 can stop the work.
- **Foundational (T006–T014)** blocks every story. T006–T009 in parallel; T010 after T009; T011 after
  T007, T008, T010; T012 after T011; T013 any time; T014 after T011.
- **US1 (T015–T021)** after Foundational. T020 after T019; T021 needs a live SigNoz (can wait for US3).
- **US2 (T022–T032)** after Foundational, independent of US1 (both touch `packages/obs/src/index.ts`:
  sequence T028/T031/T032 after T018 when one person does both).
- **US3 (T033–T036)** after US1 and US2 (the suite exercises spans, logs and budgets).
- **US4 (T037–T041)** after US2 (uses `createService()` wiring); T040 independent of T037–T039.
- **US5 (T042–T045)** after US1 (metric exists) and T035 (CLI proven live).
- **Polish (T046–T057)** after the stories; T053 after T047; T056 after everything else; T057 last.

## Parallel examples

- Foundational: T006, T007, T008, T009, T013 together.
- US1: T015, T016, T017 together, then T018.
- US2: T022, T023, T024, T025, T026 together (separate test files), then T027–T031 in order.
- US4: T037, T038, T039 together.
- Polish: T047–T052, T054, T055 together.

## Implementation strategy

1. **MVP = Setup + Foundational + US1**: budgets are measurable and the overhead is proved; R1.5 and
   R1.7 can start using the histograms.
2. **US2** next (P1): errors and cross-service traces.
3. **US3, US4**: live proof of the agent loop and production safety.
4. **US5** last: the alert pattern.
5. Polish, gates, converge, then mark R0.7 done.
