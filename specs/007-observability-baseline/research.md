# Research: Observability baseline (R0.7)

Inputs: [ADR 0012](../../docs/adr/0012-signoz-for-observability.md),
[ARCHITECTURE.md: Observability](../../ARCHITECTURE.md#observability),
[docs/observability.md](../../docs/observability.md), `scripts/signoz.ts`, `packages/obs`, and the
verified research notes of 2026-12-11 (OTel JS SDK 3.x on Bun 1.4.1, `@hono/otel` on Hono 5.0.1,
SigNoz v0.154.0 query API, MCP server v1.1.1). Where those notes were checked by running a harness,
this file says "verified"; anything else is marked "verify in T0xx" and has a task.

## R1. SDK composition and versions

- **Decision:** compose OTel JS SDK 3.x by hand in `packages/obs`: `TracerProvider({ resource, sampler,
  spanProcessors: [new BatchSpanProcessor({ exporter })] })`, `MeterProvider({ resource, readers:
  [new PeriodicExportingMetricReader({ exporter })] })`, `LoggerProvider({ resource, processors:
  [new BatchLogRecordProcessor({ exporter })] })`; register them globally with
  `trace.setGlobalTracerProvider`, `metrics.setGlobalMeterProvider` (`@hono/otel` records its metrics on
  the global meter) and `logs.setGlobalLoggerProvider`; enable `AsyncLocalStorageContextManager`;
  set the global propagator to `W3CTraceContextPropagator` only (R5).
- **Versions** (npm, 2026-12-11), added to the root catalog and declared by `packages/obs`:

  | Package | Version |
  |---|---|
  | `@opentelemetry/api` (includes the logs API) | 1.10.0 |
  | `@opentelemetry/sdk-trace`, `sdk-metrics`, `sdk-logs`, `resources`, `core`, `context-async-hooks` | 3.1.2 |
  | `@opentelemetry/semantic-conventions` | 1.45.0 |
  | `@opentelemetry/exporter-trace-otlp-proto`, `exporter-metrics-otlp-proto`, `exporter-logs-otlp-proto` | 0.302.0 |
  | `@hono/otel` (peer `hono >=4`; verified on Hono 5.0.1) | 1.4.1 |

- **Do not add:** `@opentelemetry/api-logs` and `sdk-trace-base`/`sdk-trace-node` (removed in 3.x; npm
  still serves old versions), `sdk-node` (pulls every exporter, adds only env/file config),
  auto-instrumentations, `instrumentation-undici` (no spans on Bun 1.4.1), gRPC exporters (need
  `@grpc/grpc-js`, untested on Bun).
- **Rationale:** ADR 0012. 3.x is current; 2.x code (including SigNoz's Bun guide samples) uses removed
  APIs (`new BatchSpanProcessor(exporter)`, `sdk-trace-node`). Bun resolves the 3.x packages' Node
  build through the `node` condition (verified: `hostDetector` present).
- **Alternatives:** `sdk-node` with env config (rejected in ADR 0012); 2.x packages (support ends in a
  year, new code should not start there).
- **3.x facts that change code:** `sdk-trace` no longer reads `OTEL_TRACES_SAMPLER`,
  `OTEL_TRACES_SAMPLER_ARG` or `OTEL_BSP_*`, so `packages/obs` parses the sampler itself (R4) and passes
  batch options explicitly; `forceFlushTimeoutMillis` is gone, use `forceFlush({ timeoutMillis })`;
  `logs.setGlobalLoggerProvider()` returns a boolean. The OTLP exporters still read
  `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS`; `packages/obs` passes the endpoint
  explicitly anyway so the default (`http://localhost:4318`) is ours and tested.

## R2. Bun runtime specifics

- No auto-instrumentation works on released Bun (≤ 1.4.5): `fetch`, `Bun.serve`, `Bun.sql` and
  `Bun.redis` produce no spans and `module.register` is a no-op (verified on 1.4.1). Every outbound
  call gets a manual span through `packages/obs` helpers.
- `AsyncLocalStorage` works across `await` and `setTimeout` (verified), but not into `Worker`,
  `MessagePort` or `BroadcastChannel` events: callers pass a carrier (R5) by hand. R1.4's snapshot
  `Worker` uses the same helpers.
- **Pinned Bun:** R0.1 pins 1.4.5; the harness ran on 1.4.1. T005 re-runs the verification on the
  pinned version before anything is built on it.
- **Revisit** when a Bun release includes oven-sh/bun#49415 (merged after 1.4.5): if
  `instrumentation-undici` then traces `fetch`, remove the hand-made CLIENT span in `tracedFetch()` or
  spans duplicate (docs/capabilities.md risk row).

## R3. Server spans with `@hono/otel`

- **Decision:** `createService()` installs `httpInstrumentationMiddleware` first, with
  `getRoute: (c) => routePath(c, -1)`, `spanNameFactory: (c) => \`${c.req.method} ${routePath(c, -1)}\``
  (`routePath` from `hono/route`) and `getUrlFull` returning origin + path without the query; header
  capture stays off. A thin wrapper skips the middleware for `/healthz` and `/readyz`.
- **Why the options:** on Hono 5.0.1 the default span name and `http.route` are `GET /*` for every
  route (verified). With `routePath(c, -1)` they are `GET /a/:id`, and mounted sub-apps give the full
  pattern; unmatched routes still give `/*`, which is acceptable (spec edge case).
- **Status:** the middleware sets ERROR only for 5xx and escaped errors (verified; 4xx including
  `HTTPException` 4xx are not errors), matching ARCHITECTURE.md.
- **Resource:** `serviceName` in the middleware config is only a span attribute, so `service.name`
  lives on the Resource (R1).
- **Metrics:** the middleware records `http.server.request.duration` and `http.server.active_requests`
  on the global meter for every request regardless of trace sampling (FR-021).

## R4. Sampling

- **Decision:** `buildSampler(config)`:
  - root: `AlwaysOn` when the environment is `local` and no sampler is set; otherwise
    `TraceIdRatioBased(ratio)` with ratio from `OTEL_TRACES_SAMPLER_ARG` (default 0.01);
  - parent-based: `ParentBased({ root })` for trusted processes; for the public ingress apps
    (`ad-server`, `rtb-gateway`, `tracker`) without `OBS_TRUST_INBOUND_TRACEPARENT=1`:
    `ParentBased({ root, remoteParentSampled: root, remoteParentNotSampled: root })`;
  - `OTEL_TRACES_SAMPLER` overrides the kind (`always_on`, `always_off`, `traceidratio`,
    `parentbased_always_on`, `parentbased_always_off`, `parentbased_traceidratio`); the untrusted
    override of remote parents still applies to the `parentbased_*` kinds at public ingress apps.
  - Invalid values: one warning naming the variable, then the default (OTel's env-config convention);
    a ratio outside [0, 1] is invalid.
- **Rationale:** verified locally: with ratio 0, plain requests are dropped and requests with
  `traceparent ...-01` are kept under the default `remoteParentSampled = AlwaysOn`; with the override
  they go back to the ratio but keep their trace ID. `TraceIdRatioBased` decides from the trace ID, so
  every service of a trace makes the same decision (the 1% at `ad-server` is the same 1% at
  `rtb-gateway`).
- **Why not strip the header at public ingress:** `@hono/otel` reads `c.req.header()` directly, so
  stripping means rebuilding the `Request`, and the trace ID would be lost for correlation.
- **Where the list lives:** `PUBLIC_INGRESS_SERVICES` in `packages/obs`, matching the constitution's
  hot-path definition; a unit test pins it. Apps cannot forget a flag.
- **Environment:** `deployment.environment.name` from `OTEL_RESOURCE_ATTRIBUTES` (default `local`).

## R5. Propagation: HTTP, Kafka headers, Workers

- **W3C trace context only.** ARCHITECTURE.md says baggage is not propagated and public ingress ignores
  inbound `baggage`; so the global propagator is `W3CTraceContextPropagator`, not the composite with
  baggage (the research notes suggested the composite; ARCHITECTURE.md wins).
- **`tracedFetch()`**: starts a CLIENT span, calls `propagation.inject` into the request headers
  (verified: the downstream sees a valid `traceparent` naming the client span), and takes an optional
  `Deadline` from `packages/deadline`: it sends `x-deadline-ms` (`deadline.headers()`, constant
  `DEADLINE_HEADER`) and aborts at `deadline.budgetFor(timeoutMs, marginMs)`; with 0 left it throws
  `TimeoutError` without sending. Dependency `obs → deadline` is package → package; `deadline` imports
  nothing, so no cycle. Circuit breakers stay with callers (`packages/deadline`).
- **Kafka**: carrier helpers take a plain header map whose values may be `string`, `Uint8Array`
  (`Buffer`) or arrays of them, so they work with whichever client R0.2 picks. `withProducerSpan(topic,
  fn)` gives `fn` the headers to attach; `withConsumerSpan(topic, headers, fn)` continues the producer's
  trace as a child (ARCHITECTURE.md: "a beacon's trace continues into `stream-workers`"). Span names
  and attributes follow messaging semconv (`send <topic>`, `process <topic>`, `messaging.system=kafka`,
  `messaging.destination.name`, `messaging.operation.type`). The message key (`event_id`) is not an
  attribute.
- **Header names** are W3C's (`traceparent`, `tracestate`). They are not a `packages/events` contract
  (that home owns topic names, keys and DLQ rules); `packages/obs` owns propagation, and R0.2's wrapper
  or R1.7 calls these helpers.

## R6. Exceptions, recorded once

- SigNoz's Exceptions view is built from span events named `exception` (log records do not feed it);
  `exception.type` and `exception.message` drive grouping. `recordException` does not change status,
  so set ERROR separately (verified).
- **Problem:** `withSpan()` records the exception on its span and rethrows. Hono catches the error at
  the handler's dispatch level, sets `c.error` and calls `onError`; `@hono/otel` then sees `c.error`
  and records it again on the SERVER span: two events for one failure.
- **Decision:** `withSpan()` (and `tracedFetch()`) mark each recorded error in a module-level
  `WeakSet`. `createService()` installs `app.onError`, which (a) for an already-recorded error clears
  `c.error` so `@hono/otel` only sets ERROR from the 5xx status, and (b) otherwise leaves it, so
  `@hono/otel` records it once on the SERVER span. `onError` returns `HTTPException.getResponse()` or
  `500 Internal Server Error` as Hono does today, and logs through the logger (with `trace_id`)
  instead of `console.error`. `recordError(err)` is exported for errors handled inside a handler
  (for example a skipped DSP).
- **Verify in T028 (gate: T023):** that clearing `c.error` in `onError` stops `@hono/otel` from recording; the unit
  test (one exception event per trace) is the gate. If it does not, the fallback is that `withSpan()`
  stops recording when the error escapes to Hono and only sets status, and the SERVER span records it.

## R7. Logs and trace correlation

- Logs emitted with `logs.getLogger(service).emit()` inside an active span carry its trace and span
  IDs (verified), so SigNoz links them without a log pipeline. The stdout JSON line adds `trace_id`
  and `span_id` from the active span (absent outside a span).
- Severity mapping: debug → DEBUG (5), info → INFO (9), warn → WARN (13), error → ERROR (17).
- **Access log** (FR-015, open decision): the request middleware writes its `request` line only when
  the request's span is sampled or the status is ≥ 500. Locally (always on) nothing changes.

## R8. Redaction

- **Decision:** two places, both cheap: (1) the logger redacts fields (at any depth) and the message
  before writing stdout and emitting; (2) `RedactingSpanExporter` and `RedactingLogExporter` wrap the
  OTLP exporters and rewrite attributes, event attributes (including `exception.message` and
  `exception.stacktrace`) and log bodies inside the batch export, off the request path. `url.full` is
  already query-free (R3).
- **Keys** (`REDACTED_KEYS`, exact match, case-insensitive): `tk`, `token`, `listener_id`, `listenerId`,
  `listener.id`, `ip`, `client_ip`, `client.address`, `network.peer.address`, `ifa`, `device_id`,
  `device.id`. Pattern in strings: `tk=<value>` up to `&`, whitespace or end. Marker: `[redacted]`.
- **Why an exporter wrapper, not a span processor:** in 3.x, ended spans are read-only; rewriting at
  export keeps the hot path untouched and covers attributes set by `@hono/otel` too.
- **Alternatives:** redact only in helpers (misses `@hono/otel` and direct `span.setAttribute`);
  an allow-list of attributes (safer, but blocks every later entry's attributes until listed; too
  rigid for a baseline).
- The current tracker mock logs `token`; after this entry it shows `[redacted]`. R1.7 replaces the log.

## R9. Export, back-pressure and shutdown

- Batch processors with explicit options (3.x no longer reads `OTEL_BSP_*`): `maxQueueSize` 2048,
  `maxExportBatchSize` 512, `scheduledDelayMillis` 2000, `exportTimeoutMillis` 10000. A full queue
  drops new spans. Logs use the same numbers. Metrics: `PeriodicExportingMetricReader` every 15 s,
  timeout 10 s, cumulative temporality (SigNoz default). Memory bound: about 2048 spans + 2048 log
  records per process, a few MB.
- **Collector down:** a wrapper around each exporter checks the export result; on failure it logs
  `telemetry export failed` with the signal and reason at most once per signal per 60 s, and drops the
  batch (the exporter's own bounded retry is kept). No `diag` logger is installed otherwise.
- **Shutdown:** `serve()` handles SIGTERM and SIGINT: `server.stop()`, then
  `shutdownTelemetry(5000)` (`forceFlush({ timeoutMillis })` then `shutdown()` on each provider),
  then exit 0. The console's `index.ts` does the same with its own server. No per-request flush.

## R10. Budget metrics

- One histogram per Latency budgets row, in seconds, with explicit boundaries that include the
  threshold (passed as `advice.explicitBucketBoundaries` at creation; verify in T018 that SDK 3.x
  honors advice, else register a View per instrument):

  | Budget id | Row | Histogram | Threshold | Boundaries (s) | Recorded by |
  |---|---|---|---|---|---|
  | `direct_sold_decision` | Direct-sold decision | `sirius.budget.direct_sold_decision.duration` | 0.015 | 0.001, 0.0025, 0.005, 0.0075, 0.01, 0.0125, 0.015, 0.02, 0.03, 0.05, 0.1, 0.25 | R0.7 (`ad-server` `/vast`) |
  | `rtb_decision` | Decision with RTB | `sirius.budget.rtb_decision.duration` | none (per request `tmax`; default 0.25) | 0.005, 0.01, 0.025, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.5, 1 | R3.1 |
  | `beacon` | Beacon (`tracker`) | `sirius.budget.beacon.duration` | 0.03 | 0.001, 0.0025, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.1, 0.25, 0.5 | R0.7 (`tracker` `/t`) |
  | `ssai_decision` | SSAI decision | `sirius.budget.ssai_decision.duration` | none (per break lead time) | 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5 | R4.2 |
  | `campaign_change_to_live` | Campaign change → live | `sirius.budget.campaign_change_to_live.duration` | 30 | 1, 2, 5, 10, 15, 20, 25, 30, 45, 60, 120, 300 | R1.4 |
  | `impression_to_report` | Impression → report | `sirius.budget.impression_to_report.duration` | 120 | 5, 10, 20, 30, 45, 60, 90, 120, 180, 300, 600 | R1.9 |

- **Attribute:** `outcome` ∈ `ok` (< 400), `client_error` (4xx), `server_error` (5xx or thrown);
  bounded cardinality. Later entries may add bounded attributes (for example `decision.path`).
- **Where the time is measured:** `measureBudget(id)` is route middleware placed before the handler,
  so it covers handler work (including, for the beacon, the Kafka ack R1.7 adds) and excludes network
  time; `recordBudget(id, seconds, attrs)` serves non-HTTP rows.
- **Enforcement:** a unit test parses the ARCHITECTURE.md Latency budgets table (the `Path` column) and
  compares it with the catalog's `row` labels; a row added to the table without a catalog entry fails
  `bun test`.
- **Why not only `http.server.request.duration`:** it covers HTTP only, and its semconv default buckets
  (0.005, 0.01, 0.025, …) have no boundary at 0.015 or 0.03, so "share above budget" would be
  interpolated. See R12.

## R11. Design It Twice: the `packages/obs` telemetry API

Requirement: every app gets traces, metrics and logs with no setup of its own; per-request work
creates spans and records budgets; tests can observe telemetry; nothing on a request waits on
export. Callers: 15 apps through `createService()`, later entries' helpers (Kafka wrapper, snapshot
Worker, DSP fan-out). Hidden decisions: SDK composition, exporters, sampler, propagator, redaction,
back-pressure, shutdown.

| | A. Ambient global, initialised by `createService()` (chosen) | B. Explicit `Telemetry` object injected | C. Setup only; apps use the OTel API directly |
|---|---|---|---|
| Surface | `createService`, `withSpan`, `tracedFetch`, carrier and messaging helpers, `measureBudget`/`recordBudget`, `recordError`, `currentTraceIds`, `shutdownTelemetry`; `testing`: `useInMemoryTelemetry()` | Same functions as methods of a `Telemetry` returned by `initTelemetry()` and threaded through every app module | `initTelemetry()` only |
| Hidden | everything above | everything above | only exporter setup; naming, redaction marks, exception-once, deadline headers left to each caller |
| Dependencies | apps → obs; obs → OTel, deadline | same, plus every app module takes a parameter | apps → OTel directly (15 new direct deps) |
| Errors | helpers set ERROR and record once (R6) | same | each caller's own; duplicates likely |
| Testability | `useInMemoryTelemetry()` swaps global providers in the `testing` export | easiest: pass an in-memory instance | needs global swaps anyway |
| Tradeoff | ambient state (OTel's own model: context is global via ALS anyway) | plumbing through every handler for no isolation gain, since OTel context is global | spreads policy; violates "apps never configure exporters" |

Chosen **A**: OTel's context and providers are process-global by design, so B's explicit object buys
plumbing, not isolation; C fails ARCHITECTURE.md ("apps create spans but never configure exporters")
and the deletion test in reverse (the policy would scatter). Initialisation is idempotent: the first
`createService()` in a process wins; one service per process.

## R12. Design It Twice: budget measurement

| | A. One histogram, `budget` attribute | B. One histogram per row from a catalog (chosen) | C. Reuse `http.server.request.duration` |
|---|---|---|---|
| Surface | `recordBudget(id, s)` | `BUDGETS`, `measureBudget(id)`, `recordBudget(id, s, attrs)` | none |
| Boundaries | one set from 1 ms to 600 s (~25 buckets) for every row | tailored per row, threshold included | semconv defaults, no 15 ms or 30 ms edge |
| Alerts | filter on attribute | metric name is the budget | filter on route; non-HTTP rows impossible |
| Coverage | all rows | all rows | HTTP rows only |
| Cost | wide buckets per series | small, exact | free |

Chosen **B**: exact threshold edges make "p99 vs budget" and "share above budget" precise; a catalog
gives the enforcement test (R10) and a single place later entries record into. A loses precision for
fast rows; C cannot measure campaign change → live or impression → report.

## R13. Design It Twice: trace carrier helpers for Kafka and Workers

| | A. Generic carrier helpers + messaging span wrappers in obs (chosen) | B. obs wraps the Kafka producer/consumer | C. Each producer/consumer calls `propagation.inject/extract` itself |
|---|---|---|---|
| Surface | `injectTraceContext(carrier)`, `extractTraceContext(carrier)`, `withProducerSpan`, `withConsumerSpan` | `tracedProducer(client)` | none |
| Dependency | none on the Kafka client | obs → Kafka client (R0.2 not decided) | apps → OTel API |
| Reuse | Kafka headers and `Worker` messages | Kafka only | — |
| Tests | round trip with string and byte values; parent/child | needs the client | per caller |

Chosen **A**: R0.2 picks the client in parallel; A keeps obs independent of it and serves R1.4's
Worker too. The contract test (`trace-carrier.contract.test.ts`) is exported for the Kafka wrapper to
run on its side.

## R14. SigNoz CLI additions and alert rules

- **`budgets [service] [--since 30m]`**: a v5 `query_range` with `signal: "metrics"`, one builder query
  per catalog histogram, `p99` space aggregation, grouped by `service.name`; prints
  `<budget> <service> p99=<ms> threshold=<ms> OK|OVER|no data`. Exact metric-query fields verified
  against v0.154.0 in T021 (use `/api/v5/query_range/preview?verbose=false` to dry-run; viewer role is
  allowed).
- **Existing commands** keep their shapes (verified against the MCP server's source, never against a
  live SigNoz until now); the live suite (R15) is their first real check, and any field that differs
  is fixed in `scripts/signoz.ts` in the same task.
- **Alert rules as files:** `infra/compose/signoz/alerts/<rule>.json`, stored in SigNoz's own rule
  JSON (the shape its rules API accepts and its UI exports), so a file can also be imported by hand
  and the CLI does no translation. The vendored-config README gets a row saying this folder is ours,
  not vendored.
- **`apply-alerts`** (mutating, explicitly named): reads every file, lists rules, and creates or
  updates by rule name; needs `SIGNOZ_EDITOR_API_KEY` (a `signoz-editor` service-account key) and
  refuses with only `SIGNOZ_API_KEY`. Rules API path and payload (`/api/v1/rules` or its v2
  successor in v0.154.0) verified in T042 by creating the rule in the UI and exporting it.
- **The rule:** "ad-server direct-sold decision p99 above 15 ms", metric
  `sirius.budget.direct_sold_decision.duration`, p99 over 5 min, evaluated every minute, severity
  warning, no notification channel (open decision).
- **Alternatives:** a small own format translated by the CLI (decoupled from SigNoz versions, but a
  translation layer to maintain and test for one rule); rules created only by hand in the UI (not
  repeatable, not reviewable).

## R15. Live-SigNoz suite and CI

- **Decision:** `*.obs.integration.test.ts` files, wrapped in `describe.skipIf(!process.env.OBS_INTEGRATION)`.
  R0.1's `bun run test:integration` (CI, `core` only) loads them and reports them skipped;
  `bun run test:obs` sets `OBS_INTEGRATION=1` and runs only them. With the flag set, a missing key or
  unreachable SigNoz fails in under 15 s with the setup hint.
- **What it checks:** a uniquely named service (`obs-it-<random>`) exports, with telemetry enabled
  against `OTEL_EXPORTER_OTLP_ENDPOINT`, a request with a known trace ID that goes through a traced
  step that throws, a log line and budget observations; after `shutdownTelemetry()` it polls each CLI
  command (run as a subprocess, so the CLI itself is tested) until the data appears or 90 s pass.
  With `SIGNOZ_EDITOR_API_KEY` set it also applies alerts twice and checks the rule exists once.
- **CI:** not added (open decision). Reasons: ~4 GB and minutes for the `obs` profile; the first admin
  must sign up before the collector accepts OTLP (docs/capabilities.md risk row), which in CI means
  SigNoz's internal registration and service-account APIs; R0.1's run budget is 15 min. The unit run
  still exercises the OTLP/HTTP export path against a loopback receiver (`Bun.serve` on port 0), so
  CI catches SDK and exporter regressions.

## R16. Telemetry off in unit tests

- **Decision:** a `[test] preload` entry in R0.1's root `bunfig.toml` loads `scripts/test-setup.ts`,
  which sets `process.env.OTEL_SDK_DISABLED ??= "true"`. Tests that check telemetry call
  `useInMemoryTelemetry()` from `@open-sirius/obs/testing`, which installs in-memory exporters
  regardless of the flag and resets them between tests. The live suite sets the flag to `false` itself.
- **Why preload:** one place, applies to unit and integration runs, and does not depend on a
  `.env.test` file. It adds to R0.1's `bunfig.toml` without changing its exclusion rule or commands.

## R17. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow or down | Behavior | Effect |
|---|---|---|---|
| OTLP collector (SigNoz ingester), per process, in the background | Refuses, times out, or errors | Batches dropped after the exporter's bounded retry; queues capped at 2048; one warning per signal per minute; requests unaffected | None for listeners; telemetry gaps |
| SigNoz not initialised (no admin) | Collector resets connections | Same as down | Same |
| SigNoz query API (CLI, agents, live suite) | Down or slow | CLI fails after its 15 s timeout with the HTTP status; live suite fails with the setup hint | None for listeners; agents cannot read telemetry |
| SigNoz rules API (`apply-alerts`) | Down or rejects | Command fails, naming the rule file; nothing partially applied per rule (one call per rule) | Alert not updated |
| npm packages (OTel, `@hono/otel`) | Install fails | Install fails; re-run | None at runtime |

None of these is called per request in a blocking way. ARCHITECTURE.md's failure policy gains a row:
"SigNoz / OTLP collector | Drop telemetry, one warning per signal per minute; never block or fail a
request | None for listeners; traces, metrics and logs have a gap" (T051). No circuit breaker is
needed: export is not on the request path (Principle VI's breaker rule covers per-request calls).

## R18. Spans and latency of per-request work

R0.7 changes per-request code in every app (the `createService()` middleware) and adds route
middleware on two hot-path routes.

| Request | Spans | Budget histogram | How p99 is proved |
|---|---|---|---|
| `ad-server` `GET /vast` | SERVER `GET /vast` (decision steps arrive with R1.5) | `direct_sold_decision` | Overhead: benchmark (R19). Budget: R1.5, scripted burst + `bun run signoz budgets ad-server` |
| `tracker` `GET /t` | SERVER `GET /t` (PRODUCER `send beacons.raw` with R1.7) | `beacon` | Overhead: same middleware as `/vast`. Budget: R1.7, scripted burst + `budgets tracker` |
| `rtb-gateway` and every other app | SERVER `<METHOD> <route>` | — (R3.1 records `rtb_decision`) | No change to their budgets beyond the measured overhead |

Per-request cost added: one SERVER span (create, attributes, end into a bounded queue), two histogram
records, at most one log record. Nothing is awaited. Budget statement: **no change to the direct-sold,
RTB, beacon or SSAI budgets**; overhead ≤ 0.5 ms at p99, proved by R19.

## R19. Overhead benchmark

- `apps/ad-server/bench/telemetry-overhead.ts` (in the app, because packages must not import apps):
  spawns itself twice, once with `OTEL_SDK_DISABLED=true` and once with telemetry on, `always_on`,
  and `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:9` (closed port, the worst case: exports fail in
  the background), stdout to `/dev/null`; each run warms up 2,000 and measures 20,000 in-process
  `app.request("/vast?zone=z")` calls; prints p50/p99 per mode and the difference; exits non-zero when
  the p99 difference exceeds 0.5 ms. Run with `bun run bench:obs`; manual, not in `bun test` (timing
  in unit tests is flaky).
- In-process requests measure exactly what telemetry adds (middleware, span, metrics, log) without
  network noise.
