# Implementation Plan: Observability baseline

**Branch**: `007-observability-baseline` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/007-observability-baseline/spec.md`

## Summary

R0.7 (depends on R0.1) replaces the stdout-only logger mock in `packages/obs` with OpenTelemetry SDK
3.x composed by hand: tracer, meter and logger providers with bounded batch processors exporting
OTLP/HTTP protobuf to SigNoz in the `obs` profile, an `AsyncLocalStorage` context manager and W3C
trace-context propagation only. `createService()` initialises it once per process and installs
`@hono/otel` server spans named by route pattern, the access log and an `onError` that keeps one
exception event per failure. New helpers: `withSpan()`, `recordError()`, `tracedFetch()` (CLIENT
span, `traceparent`, `x-deadline-ms` from `packages/deadline`), carrier and Kafka producer/consumer
span helpers, `measureBudget()`/`recordBudget()` over a six-row budget catalog checked against
ARCHITECTURE.md, redaction before stdout and export, parent-based ratio sampling with untrusted
remote parents at the public ingress apps, and shutdown flushing. `ad-server` `/vast` and `tracker`
`/t` record their budget histograms. `scripts/signoz.ts` gains `budgets` and `apply-alerts`; one alert
rule file is added; a live-SigNoz suite (`bun run test:obs`) checks every CLI command; a benchmark
(`bun run bench:obs`) proves the overhead. Research: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript on Bun 1.4.5 (pinned by R0.1; the OTel harness is re-verified on it
first).

**Primary Dependencies**: `@opentelemetry/api` 1.10.0; `@opentelemetry/sdk-trace`, `sdk-metrics`,
`sdk-logs`, `resources`, `core`, `context-async-hooks` 3.1.2; `semantic-conventions` 1.45.0;
`exporter-{trace,metrics,logs}-otlp-proto` 0.302.0; `@hono/otel` 1.4.1; Hono 5 (catalog). All added to
the root catalog and declared by `packages/obs`; `packages/obs` adds `@open-sirius/deadline`
(`workspace:*`). The root `package.json` adds `@open-sirius/obs` (`workspace:*`) as a dev dependency
so `scripts/` and `infra/compose/` tests can import it under the isolated linker. SigNoz v0.154.0
community build, collector v0.144.20, MCP server v1.1.1 (already pinned in Compose; unchanged).

**Storage**: None (no product state). Telemetry goes to SigNoz's own ClickHouse; alert rules' source of
truth is `infra/compose/signoz/alerts/*.json`.

**Testing**: `bun:test`. Unit (`packages/obs`, telemetry checked through `@open-sirius/obs/testing`'s
in-memory providers; export through a loopback OTLP receiver), app tests (`ad-server`, `tracker`
budget recording), contract test (`trace-carrier.contract.test.ts`), alert-file unit check, the
live-SigNoz suite (`*.obs.integration.test.ts`, `bun run test:obs`, `obs` profile), and a manual
benchmark (`bun run bench:obs`).

**Target Platform**: Bun services on macOS and Linux; SigNoz in Docker Compose (`obs` profile).

**Project Type**: Bun monorepo; shared adapter package plus small app and script changes.

**Performance Goals**: telemetry adds ≤ 0.5 ms at p99 to `ad-server` `/vast` (SC-003); a trace is
readable through the CLI within 30 s locally (SC-001).

**Constraints**:
- **Latency budget (Principle I):** this entry changes per-request code in every app (the
  `createService()` middleware) and adds `measureBudget` on `ad-server` `/vast` and `tracker` `/t`.
  It works within the existing budgets: **no change to the direct-sold (p99 < 15 ms), RTB (`tmax`),
  beacon (p99 < 30 ms) or SSAI budgets**; the added cost is bounded at 0.5 ms p99 and proved by the
  benchmark ([research.md R18–R19](research.md#r18-spans-and-latency-of-per-request-work)). Nothing
  on a request awaits export, flush or network; export is buffered and in the background through
  `packages/obs`, as Principle I requires.
- **Spans of per-request work and how p99 is proved** (ARCHITECTURE.md#observability): `ad-server`
  `GET /vast` → SERVER `GET /vast` + `sirius.budget.direct_sold_decision.duration`; `tracker` `GET /t`
  → SERVER `GET /t` + `sirius.budget.beacon.duration`; every other app → SERVER `<METHOD> <route>`.
  Overhead p99 by `bun run bench:obs`; the budgets themselves are proved by R1.5 and R1.7 with these
  histograms and `bun run signoz budgets` under a scripted burst.
- **Failure behavior of new dependencies (Principle VI):** OTLP collector slow/down/uninitialised →
  drop telemetry from bounded queues, one warning per signal per minute, requests unaffected;
  SigNoz query and rules APIs down → CLI fails with the HTTP status after 15 s. Table in
  [research.md R17](research.md#r17-failure-behavior-of-new-dependencies-principle-vi); a new
  ARCHITECTURE.md failure-policy row is a task. Export is not a per-request call, so no circuit
  breaker.
- No listener IDs, IPs, device IDs or tokens exported (redaction, conventions contract).
- No baggage propagated; public ingress cannot force sampling.

**Scale/Scope**: ~10 new source files and ~10 test files in `packages/obs`; edits to 2 app routes,
the console entry point, `scripts/signoz.ts`, one bench file, one alert file and its check, root
`package.json` and `bunfig.toml`, and 9 docs.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: still passes.*

| Principle | Check | Result |
|---|---|---|
| I. Hot Path Stays Hot | No Postgres, ClickHouse or LLM call added anywhere. Telemetry is buffered (bounded batch queues) and exported in the background through `packages/obs`; `forceFlush` only at shutdown. Budget statement in Technical Context: no change to any budget; overhead ≤ 0.5 ms p99, proved by a benchmark. `tracedFetch` passes `x-deadline-ms` and uses `min(own timeout, remaining − margin)` via `Deadline.budgetFor` | Pass |
| II. Impressions Are the Source of Truth | No spend, cap, billing or counting code. Budget histograms are latency measurements, never spend | Pass (not affected) |
| III. One Writer per Piece of State | No state, topic or producer added (SigNoz stores are not product state and no product code reads them; recorded in spec Assumptions). Alert rules have one source: their repo file, applied by one command | Pass |
| IV. Pure Core, Thin Apps | Pure packages untouched. `packages/obs` (not pure) gains a dependency on `packages/deadline` (package → package, acyclic: `deadline` imports nothing). Apps import only `@open-sirius/obs`, never OTel directly (types re-exported). `scripts/` and `infra/compose/` import `@open-sirius/obs` through a root dev dependency; no package imports an app; the benchmark lives in `apps/ad-server` so it can import that app | Pass |
| V. Contracts Before Code | Drafted in `contracts/`: [obs-api.md](contracts/obs-api.md) and [telemetry-conventions.md](contracts/telemetry-conventions.md) with home `packages/obs` ("Anything else"), [signoz-cli-and-alerts.md](contracts/signoz-cli-and-alerts.md) with home `scripts/signoz.ts` and `infra/compose/signoz/alerts/`. Design It Twice in research.md R11–R13. Contract test `trace-carrier.contract.test.ts` in `packages/obs` for the Kafka side to run. No dependency contract redefined: R0.1's commands and CI checks unchanged (a `[test] preload` line is added to its `bunfig.toml`; `test:obs` is a new command); `DEADLINE_HEADER` and `Deadline` imported from `packages/deadline`; topic names stay with `packages/events` | Pass |
| VI. Stated Failure Behavior | Spec edge cases and research.md R17 state slow/down behavior for the collector, SigNoz APIs and npm; a failure-policy row is added (task). No new per-request dependency, so no new breaker | Pass |
| VII. Replace Mocks, Never Extend Them | `MOCK(R0.7)` in `packages/obs/src/index.ts` is removed with the behavior it marks (grep in tasks); the docs/observability.md "Today" banner goes. No new mock behavior: the in-memory telemetry is a test double in the `./testing` export. Done only when SC pass against `core` and `obs` (`bun run test:integration`, `bun run test:obs`) | Pass |
| Technology Constraints | Bun, Hono, Zod unchanged; no Node libraries replacing Bun APIs. SigNoz was added by ADR 0012, so no new engine and no new ADR. Shared versions in the root catalog | Pass |
| Development Workflow | Implements exactly R0.7, ID first in the spec Input; gates: typecheck, `bun test`, `roadmap:graph --check`, `test:integration`, plus `test:obs` for the `obs` profile | Pass |

## Project Structure

### Documentation (this feature)

```text
specs/007-observability-baseline/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── obs-api.md
│   ├── telemetry-conventions.md
│   └── signoz-cli-and-alerts.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
package.json                                    # catalog: OTel + @hono/otel; devDeps: @open-sirius/obs; scripts test:obs, bench:obs
bunfig.toml                                     # (R0.1's) + [test] preload = ["./scripts/test-setup.ts"]
.env.example                                    # R0.7 variables: comments updated, OTEL_RESOURCE_ATTRIBUTES, SIGNOZ_EDITOR_API_KEY
scripts/
├── test-setup.ts                               # new: OTEL_SDK_DISABLED ??= "true"
├── signoz.ts                                   # + budgets, apply-alerts; fixes found by the live suite
└── signoz.obs.integration.test.ts              # new: live-SigNoz suite
packages/obs/
├── package.json                                # deps, "./testing" export, description
├── CLAUDE.md                                   # updated agent notes
└── src/
    ├── index.ts                                # exports; header (MOCK(R0.7) removed); logger, createService, serve, every
    ├── config.ts                               # env → TelemetryConfig (pure parsing + warnings list)
    ├── conventions.ts                          # PUBLIC_INGRESS_SERVICES, REDACTED, REDACTED_KEYS, span/metric names
    ├── sampler.ts                              # buildSampler(config)
    ├── telemetry.ts                            # providers, exporters, global registration, shutdownTelemetry
    ├── export.ts                               # redacting + failure-warning exporter wrappers
    ├── redact.ts                               # redaction of values, attributes, nested fields, strings
    ├── spans.ts                                # withSpan, recordError, recorded-error marks, currentTraceIds
    ├── fetch.ts                                # tracedFetch
    ├── carrier.ts                              # inject/extractTraceContext, withProducerSpan, withConsumerSpan
    ├── budgets.ts                              # BUDGETS, measureBudget, recordBudget
    ├── http.ts                                 # @hono/otel wiring, health skip, access log, onError
    ├── testing.ts                              # useInMemoryTelemetry (the ./testing export)
    ├── config.test.ts, sampler.test.ts, redact.test.ts, spans.test.ts, fetch.test.ts,
    ├── carrier.test.ts, budgets.test.ts, http.test.ts, logger.test.ts, export.test.ts,
    ├── shutdown.test.ts
    └── trace-carrier.contract.test.ts
apps/ad-server/src/app.ts                       # measureBudget("direct_sold_decision") on GET /vast
apps/ad-server/src/app.test.ts                  # + budget observation test
apps/ad-server/bench/telemetry-overhead.ts      # new: overhead benchmark
apps/tracker/src/app.ts                         # measureBudget("beacon") on GET /t
apps/tracker/src/app.test.ts                    # + budget observation test
apps/console/src/index.ts                       # SIGTERM/SIGINT: stop server, shutdownTelemetry
infra/compose/signoz/alerts/ad-server-direct-sold-p99.json   # new: the first rule
infra/compose/signoz/alerts.test.ts             # new: unit check of rule files
infra/compose/signoz/README.md                  # row: alerts/ is ours, not vendored
docs/observability.md, docs/testing.md, docs/development.md, docs/capabilities.md,
ARCHITECTURE.md (failure policy row; Observability links), ROADMAP.md (R0.7 status)
```

**Structure Decision**: all telemetry lives in `packages/obs`, split by concern into small modules
behind the one `index.ts` export plus the `./testing` export; apps change only where a budget is
recorded or a process shuts down outside `serve()`. CLI and live suite in `scripts/`, rule files next
to the vendored SigNoz configs (marked as ours), the benchmark in the app it measures.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R19, including Design It Twice for the telemetry API (R11), budget
  measurement (R12) and trace carriers (R13).
- [data-model.md](data-model.md): configuration, budget catalog, telemetry shapes, alert files; no state.
- [contracts/](contracts/): API and conventions (home `packages/obs`); CLI, alert files and commands.
- [quickstart.md](quickstart.md): validation run for every story and success criterion.

## Build-right closeout

```text
Principles applied: requirements fit (R0.7 cell only; failure-policy counters and unrecorded budget
  rows deferred to their entries), dependency direction (apps → obs → deadline; apps never import
  OTel; bench inside the app it measures), small public surface (one index export + testing export,
  OTel types re-exported), side effects (export, signals and env reads in telemetry/config modules;
  parsing and redaction pure), failure semantics (telemetry never throws into callers; one warning
  per minute), security (redaction, untrusted ingress sampling, no baggage, keys only from the shell,
  editor key separate from the viewer key), enforcement (budget catalog vs ARCHITECTURE.md table,
  public ingress list, alert-file check, exception-once test, overhead benchmark).
Required changes: none.
Enforcement gap: the live-SigNoz suite and the benchmark are not in CI (open decision); they are
  done-gates for this entry and are run by hand afterwards.
Residual risk: SigNoz internals (rules API path, v5 metrics query fields) are verified only at
  implementation time against v0.154.0; clearing `c.error` to keep one exception event depends on
  Hono 5 and @hono/otel 1.4.1 behavior (fallback in research.md R6).
```
