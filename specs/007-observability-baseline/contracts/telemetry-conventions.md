# Contract: telemetry conventions (configuration, names, redaction)

- **Home:** `packages/obs` (constitution V, "Anything else"). Configuration names also appear in
  `.env.example`; names of spans and metrics are what SigNoz queries, the alert rule and
  `scripts/signoz.ts` depend on. A task moves this table into the `packages/obs` header and
  `src/conventions.ts` (constants), and docs/observability.md links there.
- **Consumers:** every app, `scripts/signoz.ts` (`budgets`), the alert rule files, agents reading
  SigNoz (docs/observability.md).
- **Compatibility:** renaming a span or metric breaks saved queries and alerts; such a change updates
  the alert files and the CLI in the same change.

## Configuration (environment)

| Variable | Values | Default | Read by |
|---|---|---|---|
| `OTEL_SDK_DISABLED` | `true` disables (no-op); anything else enables | unset (enabled); `bun test` preload sets `true` | `packages/obs` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | base URL; `/v1/traces`, `/v1/metrics`, `/v1/logs` appended | `http://localhost:4318` | `packages/obs` (passed to exporters) |
| `OTEL_EXPORTER_OTLP_HEADERS` | `k=v,k2=v2` | unset | OTLP exporters |
| `OTEL_RESOURCE_ATTRIBUTES` | `k=v,...`; `deployment.environment.name` is used | environment `local` | `packages/obs` |
| `OTEL_TRACES_SAMPLER` | `always_on`, `always_off`, `traceidratio`, `parentbased_always_on`, `parentbased_always_off`, `parentbased_traceidratio` | `local`: `parentbased_always_on`; otherwise `parentbased_traceidratio` | `packages/obs` |
| `OTEL_TRACES_SAMPLER_ARG` | ratio in [0, 1] | `0.01` | `packages/obs` |
| `OBS_TRUST_INBOUND_TRACEPARENT` | `1` trusts remote parents at public ingress apps | unset (untrusted) | `packages/obs` |
| `GIT_SHA` | `service.version` | `dev` | `packages/obs` |

Invalid sampler or ratio: one warning naming the variable, then the default. `OTEL_SERVICE_NAME` is
ignored: `service.name` is always the name passed to `createService()`.

## Resource

`service.name` (app name), `service.version`, `deployment.environment.name` and
`deployment.environment` (same value; SigNoz's UI filters on the older key).

## Propagation

- W3C Trace Context only: `traceparent`, `tracestate`. No `baggage` is read, forwarded or exported.
- HTTP: `tracedFetch()` sets `traceparent` and, with a deadline, `x-deadline-ms` (name from
  `packages/deadline`).
- Kafka message headers and `Worker` messages: the same two keys as strings; readers accept string or
  byte values (UTF-8).

## Sampling

| Process | Root (no parent) | Remote parent sampled | Remote parent not sampled |
|---|---|---|---|
| Internal apps, or public ingress with `OBS_TRUST_INBOUND_TRACEPARENT=1` | root sampler | sampled | not sampled |
| Public ingress (`ad-server`, `rtb-gateway`, `tracker`), untrusted | root sampler | root sampler | root sampler |

Root sampler: `always_on` locally, `TraceIdRatioBased(ratio)` elsewhere (or per `OTEL_TRACES_SAMPLER`).
Local parents always follow their parent.

## Span names and attributes

| Kind | Name | Key attributes | Status ERROR when |
|---|---|---|---|
| SERVER (`@hono/otel`) | `<METHOD> <route pattern>` (`GET /vast`; unmatched `GET /*`) | `http.request.method`, `http.route`, `http.response.status_code`, `url.full` (no query) | 5xx or thrown |
| CLIENT (`tracedFetch`) | `spanName` or `<METHOD>` | `http.request.method`, `server.address`, `server.port`, `url.full` (no query), `http.response.status_code` | 5xx, network error, timeout |
| PRODUCER | `send <topic>` | `messaging.system=kafka`, `messaging.destination.name`, `messaging.operation.type=send` | thrown |
| CONSUMER | `process <topic>` | `messaging.system=kafka`, `messaging.destination.name`, `messaging.operation.type=process` | thrown |
| INTERNAL (`withSpan`) | caller's name, `<area>.<step>` (for example `decision.filter`, `snapshot.load`) | caller's | thrown |

`/healthz` and `/readyz` produce no SERVER span. Exception events: `exception.type`,
`exception.message`, `exception.stacktrace`, one per failure per trace.

## Metrics

| Metric | Kind | Unit | Attributes | Source |
|---|---|---|---|---|
| `http.server.request.duration` | histogram | s | method, route, status | `@hono/otel`, every request |
| `http.server.active_requests` | up-down counter | 1 | method | `@hono/otel` |
| `sirius.budget.<budget id>.duration` | histogram | s | `outcome` ∈ `ok`, `client_error`, `server_error` | `measureBudget` / `recordBudget` |

### Budget catalog (`BUDGETS`)

| Budget id | `row` (ARCHITECTURE.md Latency budgets `Path`, verbatim) | Threshold (s) | Boundaries (s) | Recorded by |
|---|---|---|---|---|
| `direct_sold_decision` | Direct-sold decision | 0.015 | 0.001, 0.0025, 0.005, 0.0075, 0.01, 0.0125, 0.015, 0.02, 0.03, 0.05, 0.1, 0.25 | R0.7 (`ad-server` `GET /vast`) |
| `rtb_decision` | Decision with RTB | null (per request `tmax`) | 0.005, 0.01, 0.025, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.5, 1 | R3.1 |
| `beacon` | Beacon (`tracker`) | 0.03 | 0.001, 0.0025, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.1, 0.25, 0.5 | R0.7 (`tracker` `GET /t`) |
| `ssai_decision` | SSAI decision (`ssai-stitcher`) | null (per break lead time) | 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5 | R4.2 |
| `campaign_change_to_live` | Campaign change → live | 30 | 1, 2, 5, 10, 15, 20, 25, 30, 45, 60, 120, 300 | R1.4 |
| `impression_to_report` | Impression → report | 120 | 5, 10, 20, 30, 45, 60, 90, 120, 180, 300, 600 | R1.9 |

The `row` strings are checked against the table by `packages/obs/src/budgets.test.ts`.

## Redaction

- Marker: `[redacted]`.
- Keys (exact, case-insensitive), in span attributes, span event attributes, log attributes and log
  fields at any depth: `tk`, `token`, `listener_id`, `listenerId`, `listener.id`, `ip`, `client_ip`,
  `client.address`, `network.peer.address`, `ifa`, `device_id`, `device.id`.
- In string values (log messages, `exception.message`, `exception.stacktrace`): `tk=<value>` up to `&`,
  whitespace or end becomes `tk=[redacted]`.
- Applied before stdout and inside the batch export, never as an extra step on the request path.

## Export

OTLP/HTTP protobuf. Batch: queue 2048, batch 512, delay 2 s, timeout 10 s (spans and logs). Metrics:
every 15 s, cumulative. Collector failure: drop, one warning per signal per 60 s. Flush only at
shutdown, bounded at 5 s.
