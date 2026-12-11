# Data model: Observability baseline (R0.7)

No product state is added (constitution III: no Postgres, Valkey, MinIO, ClickHouse or Kafka data;
no State or Kafka topics row). The entities below are in-process configuration, in-repo files, and
the telemetry shapes exported to SigNoz. Exact names: [contracts/telemetry-conventions.md](contracts/telemetry-conventions.md).

## TelemetryConfig (in process, derived once per process)

| Field | Type | From | Rule |
|---|---|---|---|
| `service` | string | `createService(name)` | Resource `service.name`; first call wins |
| `version` | string | `GIT_SHA` | default `dev` |
| `environment` | string | `OTEL_RESOURCE_ATTRIBUTES` `deployment.environment.name` | default `local` |
| `enabled` | boolean | `OTEL_SDK_DISABLED` | `false` only when the value is `true` |
| `endpoint` | URL | `OTEL_EXPORTER_OTLP_ENDPOINT` | default `http://localhost:4318`; invalid → warning, default |
| `sampler` | enum of 6 kinds | `OTEL_TRACES_SAMPLER` | default by environment; invalid → warning, default |
| `ratio` | number in [0, 1] | `OTEL_TRACES_SAMPLER_ARG` | default 0.01; invalid → warning, default |
| `trustInboundTraceparent` | boolean | service ∉ `PUBLIC_INGRESS_SERVICES`, or `OBS_TRUST_INBOUND_TRACEPARENT=1` | |

Lifecycle: `uninitialised → active | disabled → shut down`. `createService()` moves it out of
`uninitialised`; `shutdownTelemetry()` moves it to `shut down` (idempotent). Tests use
`useInMemoryTelemetry()`, which installs an `active` in-memory configuration and `uninstall()` returns
to `uninitialised`.

## Budget (catalog constant, `BUDGETS`)

| Field | Type | Rule |
|---|---|---|
| `id` | `BudgetId` (6 values) | one per ARCHITECTURE.md Latency budgets row |
| `row` | string | equals that row's `Path` cell verbatim (checked by a unit test) |
| `metric` | string | `sirius.budget.<id>.duration` |
| `unit` | `"s"` | |
| `thresholdSeconds` | number or null | null only for per-request budgets (RTB `tmax`, SSAI lead time); matches the table's target |
| `boundaries` | ascending numbers | include `thresholdSeconds` when not null |
| `recordedBy` | roadmap entry id | R0.7 for `direct_sold_decision` and `beacon`; later entries for the rest |

## Budget observation (exported metric data point)

`metric`, value in seconds, attribute `outcome` ∈ {`ok`, `client_error`, `server_error`}, resource
attributes. Outcome: status < 400 → `ok`; 400–499 → `client_error`; ≥ 500 or thrown → `server_error`.

## Span (exported)

| Field | Rule |
|---|---|
| kind | SERVER, CLIENT, PRODUCER, CONSUMER or INTERNAL |
| name | per conventions table; never a raw path |
| status | ERROR only per conventions table (4xx is never ERROR) |
| events | at most one `exception` event per failure per trace |
| attributes | redacted; no query strings in `url.full`; no message keys; no baggage |

## Trace carrier

A string-keyed map: `traceparent` (required when a context is active, W3C format
`00-<32 hex>-<16 hex>-<2 hex>`), `tracestate` (optional). Readers accept string, UTF-8 bytes, or an
array whose first element is used. Malformed → no parent (new root).

## Log record (stdout and exported)

stdout JSON: `ts`, `level`, `service`, `msg`, fields…, plus `trace_id` and `span_id` when a span is
active. Exported: severity number and text, body = `msg`, attributes = fields (redacted), trace
context from the active span.

## Alert rule file (`infra/compose/signoz/alerts/<name>.json`)

SigNoz rule JSON for the pinned version. Validation: name equals file name; references exactly one
metric, which is a `BUDGETS` metric; threshold equals that budget's threshold when it has one.
State: `file only → applied` (by `apply-alerts`, matched by name; re-applying updates in place).

## Redaction key set (constant)

The keys and string pattern in the conventions contract; the marker is `[redacted]`.
