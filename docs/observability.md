# Observability: running SigNoz and reading traces

How to run SigNoz locally and use it to check a change: latency, errors, slow spans and logs. This
page is for people and coding agents. The design (what gets a span, sampling, hot-path rules) is in
[ARCHITECTURE.md: Observability](../ARCHITECTURE.md#observability). Why SigNoz:
[ADR 0012](adr/0012-signoz-for-observability.md).

> **Today:** SigNoz runs, but the apps don't export anything yet. `packages/obs` still logs JSON to
> stdout (`MOCK(R0.7)`). Until [R0.7](../ROADMAP.md#r0-foundations) is done, only the setup steps
> below apply.

## Run it

```bash
bun run infra:obs          # the obs profile: SigNoz, its ClickHouse, the OTLP ingester, the MCP server
```

The first start takes a minute or two, and the profile needs about 4 GB of memory for Docker. Then:

| What | Where |
|---|---|
| SigNoz UI and query API | http://localhost:3301 |
| OTLP ingestion (what apps export to) | gRPC `localhost:4317`, HTTP `localhost:4318` |
| SigNoz MCP server, for agents | http://localhost:8000/mcp (loopback only) |

**First run only.** Open http://localhost:3301 and create the admin account. Until an organization
exists, SigNoz's collector runs a no-op pipeline and refuses OTLP connections (`curl` shows
`connection reset`). Once you sign up, SigNoz pushes the real config to the collector within a
minute.

Stop it with `bun run infra:down` (every profile) or
`docker compose -f infra/compose/docker-compose.yml --profile obs stop`. Data stays in the
`signoz-*` volumes.

## Give agents read-only access

Agents use a service-account key with the `signoz-viewer` role. That role can query traces, logs and
metrics but can't change dashboards or alerts.

1. In the SigNoz UI: **Settings → Service Accounts → New**, name it `coding-agents`, role
   `signoz-viewer`, then **Keys → Add key**.
2. Put the key in your shell profile, never in a file in this repository:

   ```bash
   export SIGNOZ_API_KEY=<the key>
   ```

3. Start Claude Code from that shell. The project's [.mcp.json](../.mcp.json) registers the `signoz`
   MCP server with that key, and Claude Code asks you to approve it on first use.

SigNoz's stats reporting and analytics, and the MCP server's feedback and docs refresh, are all
turned off, so nothing is sent outside your machine. Every SigNoz port is bound to loopback.

## Check a change (the loop for agents)

Use this after changing per-request code, and before marking a task done when a plan states a
latency budget.

1. **Run the code with telemetry on.** Start the apps you changed (`bun run dev:loop`, or
   `bun run dev` from the app's folder) with the `obs` profile up. Locally every trace is sampled.
2. **Drive traffic.** Use `bun run listen`, a test, or `curl`. To find one request's trace, send your
   own trace ID:

   ```bash
   TID=$(openssl rand -hex 16); SID=$(openssl rand -hex 8)
   curl -H "traceparent: 00-$TID-$SID-01" 'http://localhost:4000/vast?zone=zone-1'
   echo $TID
   ```

   The public ingress apps (`ad-server`, `rtb-gateway`, `tracker`) honor a forced `traceparent` only
   with `OBS_TRUST_INBOUND_TRACEPARENT=1`. Locally everything is sampled anyway, so the header still
   gives you a known trace ID.
3. **Read the result.** Use the MCP tools, or the CLI fallback below:

   | Question | MCP tool | CLI |
   |---|---|---|
   | What ran, and how long did each step take? | `signoz_get_trace_details` | `bun run signoz trace <traceId>` |
   | Which spans are slowest? | `signoz_search_traces` with `orderBy: duration_nano desc` | `bun run signoz slow <service> --since 15m` |
   | p50, p99 and errors per operation | `signoz_aggregate_traces` | `bun run signoz p99 <service>` |
   | What failed? | `signoz_search_traces` with `error: true` | `bun run signoz errors [service]` |
   | What did the code log during that request? | `signoz_search_logs` with `trace_id = '<id>'` | `bun run signoz logs <traceId>` |
   | Which services are up and calling each other? | `signoz_list_services`, `signoz_get_service_map` | `bun run signoz services` |

4. **Compare against the budget.** Compare a hot-path p99 with its row in
   [Latency budgets](../ARCHITECTURE.md#latency-budgets). A single local trace only shows where the
   time goes. A p99 needs load: a scripted burst, or `apps/sim` from R2.7
   ([testing.md](testing.md#kinds-of-test)).
5. **Report what you found** with the trace ID, so a person can open the same trace in the UI.

### Reading a trace

- **A span much longer than its children** means the time went into that span's own code, or into
  an un-instrumented call. On Bun, `fetch`, `Bun.sql` and `Bun.redis` produce spans only through
  `packages/obs` helpers.
- **The same query repeated under one parent** is an N+1. On the hot path, any Postgres or ClickHouse
  span is a constitution I violation.
- **Gaps between sibling spans** are waiting: an await that could run in parallel, or a timer.
- **An ERROR span with an `exception` event** carries the type, message and stack. The span where
  the exception was handled records it once.

## CLI fallback

`scripts/signoz.ts` queries SigNoz's v5 API with the same key, for sessions without MCP and for CI:

```bash
bun run signoz slow ad-server --since 30m --limit 10
bun run signoz trace 4bf92f3577b34da6a3ce929d0e0e4736
```

It reads `SIGNOZ_URL` (default `http://localhost:3301`) and `SIGNOZ_API_KEY`.

## Troubleshooting

- **`connection reset` on 4317/4318:** see the first-run step above. If it persists, check
  `docker compose -f infra/compose/docker-compose.yml logs signoz-ingester`.
- **A trace isn't there:** export is batched, so wait a few seconds. Check that
  `OTEL_SDK_DISABLED` is not set, and that the request reached an instrumented app.
- **The MCP server answers 401:** `SIGNOZ_API_KEY` is missing or wrong in the shell that started
  Claude Code. Run `claude mcp list` to see the server's status.
- **After upgrading SigNoz:** upgrade the collector, the MCP server and the vendored configs at the
  same time ([infra/compose/signoz](../infra/compose/signoz/README.md)).
