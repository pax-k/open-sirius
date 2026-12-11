# Feature Specification: Observability baseline

**Feature Branch**: `007-observability-baseline`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.7: Observability baseline. Measure latency budgets, see errors, and let agents trace their changes. In: OpenTelemetry (SDK 3.x) in `packages/obs` per [ARCHITECTURE.md: Observability](ARCHITECTURE.md#observability): background OTLP export to SigNoz in the `obs` profile, `@hono/otel` server spans, `withSpan()` and a traced `fetch` with `traceparent` and `x-deadline-ms`, Kafka header propagation helpers, exceptions on spans, logs with `trace_id`, sampling (`always_on` locally, ~1% elsewhere, forced sampling only from trusted callers), latency histograms per budget row, one SigNoz alert rule as the pattern, `OTEL_SDK_DISABLED` for tests, `scripts/signoz.ts` checked against a live SigNoz. Per [ADR 0012](docs/adr/0012-signoz-for-observability.md)"

## Context

The constitution states latency budgets (direct-sold decision p99 < 15 ms, beacon p99 < 30 ms and
others) but nothing measures them: every app only writes JSON lines to stdout (`MOCK(R0.7)` in
`packages/obs`). SigNoz already runs in the `obs` Compose profile and agents already have a
read-only MCP server and a CLI (`scripts/signoz.ts`) to query it, but no app sends it anything, and
the CLI has never been run against a live instance.

This entry makes every app send traces, metrics and logs to SigNoz through the one shared bootstrap
package, records one latency histogram per budget row, and proves the query path end to end. It is
an infrastructure entry: the design (what gets a span, sampling, redaction, hot-path rules) is fixed
by [ARCHITECTURE.md: Observability](../../ARCHITECTURE.md#observability) and
[ADR 0012](../../docs/adr/0012-signoz-for-observability.md), which this spec follows and may name.

The people served are: the owner and contributors, who need to know whether the hot path meets its
budgets and what failed; coding agents, who must check the latency and errors of their own changes
without a person reading dashboards; and later roadmap entries (R1.4, R1.5, R1.7, R3.1, R4.2, R1.9),
which prove their budgets with what this entry provides.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Measure each latency budget (Priority: P1)

A contributor changes `ad-server` or `tracker`, drives a burst of requests, and reads the p99 of the
matching budget (direct-sold decision, beacon) next to its threshold. Every row of the Latency
budgets table has a named measurement, so the entries that build those paths (RTB, SSAI, campaign
change to live, impression to report) only record into it. Turning telemetry on does not itself
push a hot-path request toward its budget.

**Why this priority**: R1.5 and R1.7 are defined as "p99 proved with the R0.7 latency histograms";
without them no budget in the constitution can be checked.

**Independent Test**: With telemetry exported to an in-memory sink, send requests to `ad-server`'s
`/vast` and `tracker`'s `/t`; the direct-sold and beacon histograms each hold one observation per
request, with a bucket boundary at the threshold. Separately, a benchmark shows the per-request
overhead of telemetry is within its stated limit.

**Acceptance Scenarios**:

1. **Given** the budget catalog, **When** it is compared with the Latency budgets table in
   ARCHITECTURE.md, **Then** every row of the table has exactly one catalog entry (a named
   histogram with its threshold), and the check fails naming any row without one.
2. **Given** telemetry is on, **When** `ad-server` answers `GET /vast`, **Then** one observation is
   recorded in the direct-sold decision histogram, and a 4xx or 5xx answer is recorded too, with its
   outcome as an attribute.
3. **Given** telemetry is on, **When** `tracker` answers `GET /t`, **Then** one observation is recorded
   in the beacon histogram.
4. **Given** every budget histogram, **When** its bucket boundaries are read, **Then** the budget's
   threshold is one of them, so "share of requests above the threshold" is exact.
5. **Given** the same burst of requests against `ad-server` with telemetry off and with telemetry on
   (every request sampled, export to an unreachable collector), **When** the per-request durations
   are compared, **Then** the p99 difference is at most 0.5 ms.
6. **Given** the `obs` profile is up and a burst has been sent, **When** the contributor asks the CLI
   for budgets, **Then** it prints each recorded budget's p99 next to its threshold.

---

### User Story 2 - See errors and follow one request across services (Priority: P1)

A contributor opens one trace and sees what ran and how long each step took: one server span per
request named by its route pattern, a client span for every outbound HTTP call (which carries the
trace context and the remaining deadline to the next service), producer and consumer spans across
Kafka, and internal spans around steps worth timing. A failure appears once, as an exception with
its type, message and stack on the span where it was handled. Every log line written during the
request carries the trace and span IDs, so its logs can be listed from the trace.

**Why this priority**: Seeing errors is half of the entry's intent, and every later service-to-service
call (`ad-server` → `rtb-gateway`, `ssai-stitcher` → `ad-server`, `tracker` → Kafka → `stream-workers`)
relies on these helpers.

**Independent Test**: In unit tests with an in-memory sink: a route that calls a traced helper which
throws produces one trace with a server span named by route pattern, one child span, status ERROR,
and exactly one exception event; an outbound call made inside a request carries a `traceparent` that
names the client span, and an `x-deadline-ms` header with the remaining time; a message header round
trip continues the same trace.

**Acceptance Scenarios**:

1. **Given** a route `GET /items/:id`, **When** `/items/42?tk=secret` is requested, **Then** the server
   span is named `GET /items/:id`, its route attribute is `/items/:id`, and no exported attribute
   contains the query string.
2. **Given** a handler returns 404 or 400, **When** the span ends, **Then** its status is not ERROR; **given**
   it returns 5xx or throws, **Then** the status is ERROR.
3. **Given** a handler that throws inside a traced step, **When** the request ends, **Then** the whole
   trace holds exactly one exception event (type, message, stack), and the response is the same 500
   the service returned before this entry.
4. **Given** an outbound HTTP call made with the traced fetch and a deadline with 100 ms left,
   **When** the downstream service receives it, **Then** it sees a `traceparent` whose parent is the
   client span, an `x-deadline-ms` of at most 100, and the call is aborted no later than
   `min(own timeout, remaining − margin)`.
5. **Given** a deadline with no time left (after the margin), **When** the traced fetch is called,
   **Then** it fails immediately with a timeout error and sends nothing, and the client span records it.
6. **Given** a producer helper wraps a send, **When** a consumer helper processes the message with its
   headers, **Then** the consumer span is a child of the producer span in the same trace.
7. **Given** a request carries a `baggage` header, **When** the service makes outbound calls, **Then**
   no `baggage` header is forwarded and no baggage value is exported.
8. **Given** a log written inside a request, **When** it is written, **Then** the stdout line and the
   exported log record both carry the request's `trace_id` and `span_id`.

---

### User Story 3 - An agent traces its own change (Priority: P2)

A coding agent starts the apps locally with the `obs` profile up, sends a request with its own trace
ID, and then reads that trace, its slowest spans, its errors and its logs, through the MCP server or
the CLI fallback. Locally every request is sampled. The CLI has been run against a live SigNoz by a
test, so its queries and output are known to work with the pinned SigNoz version.

**Why this priority**: The third part of the entry's intent. It depends on Stories 1 and 2 producing
data.

**Independent Test**: Run the live-SigNoz test suite with the `obs` profile up and a read-only key
set: a test service exports a known trace, and each CLI command finds it.

**Acceptance Scenarios**:

1. **Given** the `obs` profile is up and the apps run with default local settings, **When** any request
   is made, **Then** its trace is exported (local sampling keeps everything).
2. **Given** a request sent with `traceparent: 00-<tid>-<sid>-01`, **When** the agent runs the trace
   command with `<tid>`, **Then** it prints that request's spans as a tree within 30 s of the request.
3. **Given** the live-SigNoz suite runs with the `obs` profile up, **When** it exports a known trace with
   an error, a log line and budget observations, **Then** each CLI command (`services`, `slow`,
   `errors`, `p99`, `trace`, `logs`, `budgets`) returns that data, and the suite fails naming the
   command that did not.
4. **Given** the live-SigNoz suite is started without SigNoz reachable or without a key, **When** it
   runs, **Then** it fails within 15 s with a message that says how to start the profile and create
   the key; it never passes silently.
5. **Given** the default integration run (`core` profile only, as in CI), **When** it runs, **Then** the
   live-SigNoz tests are reported as skipped, not run and not passed.

---

### User Story 4 - Telemetry is safe outside a laptop (Priority: P2)

In a deployed environment, about 1% of traces are kept, an outside client cannot raise that rate by
sending a sampled `traceparent` to a public ingress app, no listener identifier, IP, device ID or
token leaves the process, and a slow or absent collector never slows or fails a request. Unit tests
run with telemetry off and need no collector.

**Why this priority**: Required before any deployed environment, and by constitution I (telemetry
never awaited on a request), but no deployed environment exists yet.

**Independent Test**: Unit tests over the sampler and redaction with an in-memory sink, plus a test
that exports to a closed port and checks that requests still answer and only one warning is logged.

**Acceptance Scenarios**:

1. **Given** no sampler setting and a non-local environment, **When** root requests arrive, **Then**
   about 1% of traces are kept (the decision is made from the trace ID, so every service of a trace
   agrees).
2. **Given** a public ingress app (`ad-server`, `rtb-gateway`, `tracker`) without the trust switch,
   **When** a request arrives with a sampled `traceparent`, **Then** the sampling ratio still applies,
   while the trace ID is kept; **given** the trust switch is on, or an internal app, **Then** the
   request is sampled.
3. **Given** an attribute, log field or exception message carrying a tracking token, listener ID, IP
   address or device ID, **When** telemetry is exported or written to stdout, **Then** the value is
   replaced with a redaction marker.
4. **Given** the collector is down, **When** requests keep arriving for 5 minutes, **Then** every
   request answers as before, memory held by unsent telemetry stays bounded, and at most one export
   warning per signal per minute is logged.
5. **Given** the unit test run, **When** it starts, **Then** telemetry is off by default (no-op), no
   network connection to a collector is attempted, and tests that check telemetry turn on an
   in-memory sink explicitly.
6. **Given** a process receives SIGTERM, **When** it shuts down, **Then** buffered telemetry is flushed
   within a bounded time before exit; no flush happens per request.
7. **Given** an invalid sampler name or ratio in the environment, **When** the service starts, **Then**
   it logs one warning naming the variable and uses the default for its environment.

---

### User Story 5 - Alerts as a repeatable pattern (Priority: P3)

The owner applies one alert rule, kept as a file in the repository, to SigNoz with one command. It
fires when the direct-sold decision p99 stays above 15 ms. Later entries add alerts (stale snapshot,
overspend, caps failing open) by adding a file in the same format and running the same command.

**Why this priority**: The roadmap asks for one rule "as the pattern"; real alerting needs later
entries' signals.

**Independent Test**: Run the apply command twice against a live SigNoz with an editor key; the rule
exists once with the file's definition.

**Acceptance Scenarios**:

1. **Given** the alert rule file, **When** the unit tests run, **Then** it is validated (well-formed,
   names a metric in the budget catalog, threshold equals that budget's threshold).
2. **Given** a live SigNoz and an editor-role key, **When** the apply command runs twice, **Then** the
   rule exists exactly once and matches the file.
3. **Given** only the read-only key, **When** the apply command runs, **Then** it refuses before calling
   SigNoz and says an editor key is required.

---

### Edge Cases

- **SigNoz not set up (fresh install, no admin yet):** its collector refuses OTLP connections. Apps
  keep serving; telemetry is dropped with one warning per signal per minute
  (docs/capabilities.md open risk). The live-SigNoz suite fails with the first-run hint.
- **Collector slow** (accepts but answers late): exports time out in the background; batch queues are
  bounded and drop the newest data when full; requests are unaffected.
- **Collector returns errors** (4xx/5xx on export): same as down; no retry storm beyond the exporter's
  own bounded retry.
- **Telemetry disabled** (`OTEL_SDK_DISABLED=true`): every helper still runs the wrapped work, logs still
  go to stdout, nothing is exported.
- **Unmatched route (404):** the server span name falls back to the catch-all pattern, never the raw
  path.
- **Inbound `traceparent` malformed:** ignored; the request starts a new root trace.
- **Inbound `traceparent` not sampled (`-00`) at an internal app:** the request is not sampled (parent
  decision respected); at a public ingress app the ratio applies.
- **Error thrown and caught inside a handler** (for example a skipped DSP): recorded once on the span
  where it was handled; the request span is not marked ERROR unless the response is 5xx.
- **Work in a `Worker` thread** (snapshot parsing, R1.4): context does not cross threads by itself;
  callers inject and extract it with the same carrier helpers used for Kafka.
- **A log field holds a nested object containing a redacted key:** redaction applies at every depth.
- **Console:** it serves its UI from Bun's HTML routes and forwards `/api/*`, `/healthz` and `/readyz` to
  its Hono app; only the forwarded routes get server spans. It flushes telemetry on shutdown like the
  other apps.
- **Health probes:** `/healthz` and `/readyz` are not exported as traces or access logs, so probes do
  not crowd out real requests in sampling or in SigNoz.
- **Clock skew between services:** spans keep their own clocks; trace trees use parent IDs, not times.
- **Metrics before the first export interval:** a process that exits early flushes metrics on
  shutdown; a crash may lose up to one interval.

## Requirements *(mandatory)*

### Functional Requirements

**Setup and export**

- **FR-001**: Every backend app MUST initialise telemetry through the shared bootstrap
  (`createService()`), so no app configures exporters, samplers or propagators itself.
- **FR-002**: Telemetry MUST export traces, metrics and logs in the background over OTLP/HTTP
  (protobuf) to the endpoint in `OTEL_EXPORTER_OTLP_ENDPOINT` (default `http://localhost:4318`), through
  bounded batch queues. No export, flush or network call is awaited on a request.
- **FR-003**: Every exported signal MUST carry resource attributes `service.name` (the app's name),
  `service.version`, `deployment.environment.name` and `deployment.environment` (same value; default
  `local`).
- **FR-004**: When the collector is slow, down or failing, telemetry MUST be dropped rather than
  queued without bound, and at most one warning per signal per minute MUST be logged.
- **FR-005**: On SIGTERM or SIGINT, a service MUST stop accepting requests, flush buffered telemetry
  within 5 s, and exit; flushing MUST happen only at shutdown.
- **FR-006**: With `OTEL_SDK_DISABLED=true` telemetry MUST be a no-op: helpers run the wrapped work,
  logs go to stdout, nothing is exported or connected. The unit test run MUST default to this.
- **FR-007**: Only W3C trace context MUST be propagated. Inbound `baggage` is ignored and never
  forwarded or exported.

**Spans**

- **FR-008**: Each request handled by a service's Hono app MUST produce one SERVER span named
  `<METHOD> <route pattern>`, with `http.route` set to the pattern, `url.full` without a query string,
  and request and response header capture off. `/healthz` and `/readyz` produce no exported span.
- **FR-009**: A server span MUST have status ERROR only for a 5xx response or a thrown error; 4xx is
  not an error.
- **FR-010**: A traced-step helper MUST run work inside a child span, end the span on every path,
  and on failure set status ERROR, record the exception (type, message, stack) and rethrow.
- **FR-011**: One failure MUST produce exactly one exception event per trace, on the span where it was
  handled or where it escaped; the service's error response MUST stay as it was before this entry.
- **FR-012**: A traced fetch MUST create a CLIENT span, inject `traceparent` naming that span, and when
  given a deadline, send `x-deadline-ms` with the remaining time and abort the call at
  `min(own timeout, remaining − safety margin)`; with no time left it MUST fail without sending.
  5xx responses and network errors mark the span ERROR; 4xx do not.
- **FR-013**: Message propagation helpers MUST inject the trace context into a message-header carrier
  and extract it from one (string or byte values), and MUST provide PRODUCER and CONSUMER span
  wrappers named `send <topic>` and `process <topic>` where the consumer span is a child of the
  producer span. The same carrier helpers MUST work for hand-off to a `Worker`.

**Logs**

- **FR-014**: The logger MUST keep its current interface and stdout JSON output, add `trace_id` and
  `span_id` when a span is active, and emit each record through the OTel logs API with the same
  severity, message, fields and trace context.
- **FR-015**: The per-request access log MUST be written only for requests whose trace is sampled or
  whose response is 5xx (see Open decisions), so log volume follows trace sampling.

**Sampling**

- **FR-016**: Sampling MUST be parent-based with a trace-ID ratio at the root. Default: keep every
  trace when the environment is `local`, otherwise a ratio of 0.01. `OTEL_TRACES_SAMPLER`
  (`always_on`, `always_off`, `traceidratio`, `parentbased_always_on`, `parentbased_always_off`,
  `parentbased_traceidratio`) and `OTEL_TRACES_SAMPLER_ARG` override the default; invalid values log
  one warning and fall back to the default.
- **FR-017**: The public ingress apps (`ad-server`, `rtb-gateway`, `tracker`) MUST re-apply the ratio to
  remote parents (sampled or not) unless `OBS_TRUST_INBOUND_TRACEPARENT=1`; every other app trusts
  the parent's decision. The list of public ingress apps MUST live in the bootstrap package, not in
  each app.

**Redaction**

- **FR-018**: Before export and before writing to stdout, values under known sensitive keys (tracking
  token, listener ID, IP and client address, device advertising ID) MUST be replaced with a
  redaction marker in span attributes, span event attributes (exception messages included), log
  fields at any depth, and log messages; `tk=` query values inside strings MUST be redacted too.

**Budget metrics**

- **FR-019**: The bootstrap package MUST define a budget catalog with one entry per row of
  ARCHITECTURE.md [Latency budgets](../../ARCHITECTURE.md#latency-budgets): a histogram name, unit,
  threshold (where the row has a fixed one) and explicit bucket boundaries that include the
  threshold. A unit check MUST fail when the table and the catalog disagree.
- **FR-020**: `ad-server`'s `GET /vast` MUST record the direct-sold decision histogram and `tracker`'s
  `GET /t` the beacon histogram, once per request, with the response outcome as an attribute. Rows
  without code today (RTB, SSAI, campaign change to live, impression to report) are recorded by the
  entries that build them, using the same catalog.
- **FR-021**: HTTP server duration per route (`http.server.request.duration`) MUST be exported for
  every request, sampled or not.
- **FR-022**: Telemetry overhead per request MUST be at most 0.5 ms at p99 on `ad-server`'s `/vast`,
  measured by a repeatable benchmark (telemetry off vs on, everything sampled, collector
  unreachable).

**Agent access and CLI**

- **FR-023**: The SigNoz CLI MUST gain a `budgets` command that prints each budget histogram's p99 over
  a window next to its threshold, for a service or all services.
- **FR-024**: A live-SigNoz test suite MUST exercise every CLI command against the `obs` profile with a
  read-only key, using its own uniquely named test service, and MUST run through its own command. In
  the default integration run it MUST be reported as skipped; when run through its own command
  without SigNoz or a key it MUST fail within 15 s with setup instructions.

**Alerts**

- **FR-025**: The repository MUST hold alert rules as files in one documented format, with one rule:
  direct-sold decision p99 above 15 ms for 5 minutes, on the budget histogram.
- **FR-026**: The CLI MUST apply alert rule files idempotently (create or update by rule name) and
  MUST require a separate editor-role key; with only the read-only key it refuses before calling
  SigNoz.
- **FR-027**: A unit check MUST validate every alert rule file (format, a metric from the budget
  catalog, threshold equal to the budget's threshold).

**Housekeeping**

- **FR-028**: Every `MOCK(R0.7)` marker MUST be removed, and docs/observability.md, docs/testing.md,
  docs/development.md, docs/capabilities.md, `.env.example`, ARCHITECTURE.md (failure policy row) and
  the `packages/obs` agent notes and header MUST describe what exists.

### Key Entities

- **Telemetry configuration**: service name, version, environment, endpoint, sampler kind and ratio,
  whether inbound sampled parents are trusted, enabled or disabled; derived from the environment.
- **Budget entry**: one per Latency budgets row: id, the row it measures, histogram name, unit,
  threshold (or none when the budget is per request, such as RTB `tmax` or SSAI lead time), bucket
  boundaries, the roadmap entry that records it.
- **Span**: SERVER (per request), CLIENT (outbound HTTP), PRODUCER/CONSUMER (Kafka), INTERNAL (traced
  step); name, status, exception event, attributes after redaction.
- **Trace carrier**: a string-keyed header map holding `traceparent` (and `tracestate`), used for HTTP,
  Kafka message headers and `Worker` messages.
- **Alert rule file**: rule name, metric (from the budget catalog), condition, threshold, window,
  severity; applied to SigNoz by name.
- **Redaction key set**: the attribute and field names whose values never leave the process.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the `obs` profile up and default local settings, a request sent to `ad-server` with
  a chosen trace ID can be read back as a span tree through the CLI within 30 s, 10 times out of 10.
- **SC-002**: 100% of Latency budgets rows have a budget histogram, and both hot-path rows with code
  today (direct-sold decision, beacon) record one observation per request.
- **SC-003**: Telemetry adds at most 0.5 ms to `ad-server`'s `/vast` p99 over at least 20,000 requests
  (benchmark), so no hot-path budget changes.
- **SC-004**: With the collector stopped for 5 minutes under steady requests, 100% of requests answer
  with their usual status, and no more than 6 export warnings per signal are logged.
- **SC-005**: A failure that escapes a traced step produces exactly 1 exception event in its trace, in
  100% of the unit cases (thrown in a step, thrown in the handler, caught and handled).
- **SC-006**: In a non-local environment with default settings, between 0.5% and 1.5% of 100,000
  simulated root traces are sampled, and 0% of untrusted sampled `traceparent` requests bypass the
  ratio at public ingress apps.
- **SC-007**: 0 exported attributes, events or log records in the test suite contain a test token,
  listener ID or IP planted in requests and logs.
- **SC-008**: Every CLI command, including `budgets`, returns the expected data in the live-SigNoz suite,
  and the alert rule exists exactly once after two applies.
- **SC-009**: The unit test run makes 0 connections to the configured collector endpoint and needs no running service (tests that check export use a loopback receiver they start themselves).
- **SC-010**: The success criteria above pass against the `core` and `obs` Compose profiles
  (constitution VII).

## Assumptions

- **Technology is named by the roadmap and ADR 0012**: OTel JS SDK 3.x composed by hand (no
  `sdk-node`, no auto-instrumentation), `@hono/otel` for server spans, OTLP/HTTP protobuf to the SigNoz
  collector, SigNoz v0.154.0 community build in the `obs` profile. Versions are in
  [research.md](research.md).
- **Bun version**: R0.1 pins Bun 1.4.5; the OTel harness was verified on 1.4.1, so the implementation
  re-verifies it on the pinned version first.
- **"Locally" means `deployment.environment.name` is `local`**, which is the default when
  `OTEL_RESOURCE_ATTRIBUTES` does not set it. Any other value is "elsewhere" and defaults to 1%.
- **The trust switch is per process** (`OBS_TRUST_INBOUND_TRACEPARENT=1`), as ARCHITECTURE.md and
  docs/observability.md already describe. Trusting specific callers (by network or signature) is
  Later, with service-to-service auth.
- **Budget rows recorded now**: only direct-sold decision (`ad-server` `/vast`, whose only path is
  direct-sold until R3.1) and beacon (`tracker` `/t`). RTB (R3.1), SSAI (R4.2), campaign change to
  live (R1.4) and impression to report (R1.9) are defined in the catalog and recorded by their
  entries. Budgets that are per request (RTB `tmax`, SSAI lead time) have no fixed threshold; their
  entries record the duration and, in their own entry, the share over the request's own deadline.
- **Failure-policy counters** (caps failing open, stale snapshot, overspend) come with the entries that
  implement those behaviors (R2.2, R1.4, R2.4); this entry provides the alert pattern they follow.
- **Proving a budget under load is not this entry's job**: R1.5 and R1.7 prove their p99 "with the
  R0.7 latency histograms under a scripted burst". This entry provides the histograms, the `budgets`
  command and the overhead benchmark.
- **Live-SigNoz checks run locally, not in CI** (see Open decisions). CI keeps R0.1's five checks; the
  unit run covers SDK behavior with an in-memory sink and a loopback OTLP receiver.
- **First admin and keys are manual locally**: the person signs up in the SigNoz UI and creates a
  `signoz-viewer` key (and a `signoz-editor` key to apply alerts), per docs/observability.md; keys stay
  in the shell, never in the repository.
- **Alert notification channels are not configured**: the rule fires in SigNoz's UI; where it notifies
  (email, Slack, PagerDuty) is an owner decision outside this entry.
- **No new state under the constitution**: SigNoz's own stores are not product state, no product code
  reads them, and the alert rule's source of truth is its file in the repository. No State or Kafka
  topic table row is added. The OTLP collector is a new background dependency, so ARCHITECTURE.md's
  failure policy gains a row.
- **Kafka itself is R0.2**: this entry provides carrier-based helpers that take plain header maps, so
  they do not depend on the Kafka client R0.2 picks; R0.2 or R1.7 calls them.
- **Error responses are unchanged**: an unhandled error still answers `500 Internal Server Error` as
  Hono does today; only how it is recorded changes.
- **Units**: durations are exported in seconds, matching `http.server.request.duration`; thresholds
  are stated in milliseconds in docs and converted.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| Should CI run the `obs` profile and the live-SigNoz suite? | No. The suite runs locally through its own command and is a done-gate for this entry (constitution VII); CI keeps R0.1's five checks. Reasons: SigNoz needs ~4 GB and several minutes, bootstrapping its first admin and keys in CI uses SigNoz's internal APIs, and R0.1's run must finish in 15 min | A sixth CI job starts `obs`, creates the first admin and the keys through SigNoz's API, and runs the suite; R0.1's CI contract gains one check name |
| Should the per-request access log follow trace sampling? | Yes: written only for sampled requests and 5xx answers. Locally everything is sampled, so nothing changes for development; elsewhere, log volume drops with traces, and `http.server.request.duration` still counts every request | Keep logging every request: higher export volume in deployed environments, no code difference locally |
| Where should alerts notify? | Nowhere yet; the rule is visible in SigNoz's Alerts page | A notification channel is configured in SigNoz (by hand or as a file applied by the same command) |
| What is the deployed sampling ratio? | 0.01 (ARCHITECTURE.md "about 1%") | One environment variable per deployment |
