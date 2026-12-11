# 0012. SigNoz for traces, metrics, logs and exceptions; agents read it through MCP

- **Status:** Accepted
- **Date:** 2026-12-11
- **Supersedes:** the `grafana/otel-lgtm` choice for the `obs` profile in [ARCHITECTURE.md: Infrastructure](../../ARCHITECTURE.md#infrastructure-docker-compose)
- **Roadmap:** R0.7

## Context

R0.7 has to prove the [latency budgets](../../ARCHITECTURE.md#latency-budgets) and fire alerts. The
`obs` profile was `grafana/otel-lgtm`: one image, but four query languages (PromQL, TraceQL, LogQL,
SQL), and no first-party way for a coding agent to query it. We also want agents to measure their
own changes, which means finding a slow span, an exception or a regression without a person
reading dashboards. That needs one queryable store for all signals and a supported agent interface.

Constraints found while checking (December 2026):

- SigNoz now installs through Foundry (`foundryctl`); the old Compose files are deprecated, but
  Foundry's Compose example can be vendored and pinned.
- The `signoz/signoz` image is the enterprise build (production use needs a subscription). The
  `signoz/signoz-community` image is MIT but supports only the SQLite metastore.
- On Bun 1.4, OpenTelemetry auto-instrumentation produces no spans for `fetch`, `Bun.serve`,
  `Bun.sql` or `Bun.redis`. Manual spans and `@hono/otel` work. OTel JS SDK 3.x is current.

## Decision

- **Backend:** self-hosted SigNoz in the `obs` Compose profile: `signoz/signoz-community` with SQLite,
  its own ClickHouse and ClickHouse Keeper (no host ports, separate from our ClickHouse), the SigNoz
  OTel collector as the OTLP ingester on 4317/4318, UI and query API on host port 3301. Images are
  pinned; configs are vendored in [infra/compose/signoz/](../../infra/compose/signoz/README.md).
- **Instrumentation (R0.7, in `packages/obs`):** OTel JS SDK 3.x composed by hand (no `sdk-node`, no
  auto-instrumentation), OTLP/HTTP protobuf exporters behind batch processors, `@hono/otel` for
  server spans, manual spans for outbound calls, Kafka, Valkey, Postgres and ClickHouse. Design in
  [ARCHITECTURE.md: Observability](../../ARCHITECTURE.md#observability).
- **Errors** are span exceptions (SigNoz's Exceptions view reads span events). **Logs** go through the
  OTel logs API with `trace_id` and `span_id`, and still to stdout.
- **Agent access:** the official `signoz-mcp-server` runs in the `obs` profile, bound to loopback,
  with feedback and docs refresh turned off. Agents use a read-only `signoz-viewer` service-account
  key. `scripts/signoz.ts` is the fallback over the v5 query API for sessions without MCP and for CI.
- **Local runs sample everything;** deployed environments use ~1% head sampling, and only internal
  callers may force sampling with a `traceparent` header.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep `grafana/otel-lgtm` | One image and easy to run, but four query languages and no supported agent interface; traces, logs and errors are not correlated in one query API. |
| SigNoz enterprise image with Postgres (Foundry's default) | Needs a subscription outside development and testing; SQLite is enough for one local instance. |
| Reuse our ClickHouse for SigNoz | SigNoz needs a cluster definition, Keeper and a UDF in its ClickHouse config, and its tables would mix with event analytics. |
| Run SigNoz with `foundryctl cast` outside our Compose file | A second Compose project with its own lifecycle and port 8080, which collides with Redpanda Console. |
| `@opentelemetry/sdk-node` with auto-instrumentation | Produces no spans for Bun's built-in `fetch`, `Bun.serve`, `Bun.sql` or `Bun.redis`, and pulls in every exporter. |

## Consequences

- **Easier:** one place and one query API for traces, metrics, logs and exceptions; agents can check
  a change's latency and errors themselves through MCP.
- **Harder:** the `obs` profile is seven containers and needs about 4 GB for Docker; the one-shot UDF
  job downloads from GitHub. SigNoz, its collector, the MCP server and the vendored configs must be
  upgraded together. Every outbound call needs a manual span until Bun's diagnostics channels feed
  OTel instrumentations.
- **Revisit** when a Bun release traces `fetch` through `@opentelemetry/instrumentation-undici`
  (drop the manual fetch span), or if deployed environments need a managed backend.
