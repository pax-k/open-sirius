# packages/obs: agent notes

The adapter package every backend app boots through: `createService()` (Hono app with shared health routes and request logging), `serve()`, `every()` and the logger; from R0.7 also OpenTelemetry. Exports are in the [src/index.ts](src/index.ts) header.

## Rules here

- Every backend service starts through `createService()` and `serve()`; keep `Bun.serve({ fetch: app.fetch })` here, not copied into apps ([ARCHITECTURE.md#bun-notes](../../ARCHITECTURE.md#bun-notes)). The console is the exception and serves its HTML import itself.
- This package defines the shared `/healthz` and `/readyz` routes. Readiness logic belongs to each app, passed in as `isReady` (real checks per app are R0.5).
- Telemetry is buffered and exported in the background. Nothing here may await an export, a network call or a store on a hot-path request ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [ARCHITECTURE.md#latency-budgets](../../ARCHITECTURE.md#latency-budgets)).
- The request middleware runs on every hot-path request. Any change to it states its effect on the latency budgets in the plan ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- All OpenTelemetry setup lives here: SDK 3.x composed by hand, OTLP/HTTP to SigNoz, `@hono/otel` server spans, `withSpan()`, traced `fetch`, Kafka header propagation, sampling. No `sdk-node` or auto-instrumentation: on Bun it yields no spans ([ARCHITECTURE.md#observability](../../ARCHITECTURE.md#observability), [ADR 0012](../../docs/adr/0012-signoz-for-observability.md)).
- Trace sampling is configured here, not in apps; public ingress apps don't trust inbound `traceparent` sampling unless `OBS_TRUST_INBOUND_TRACEPARENT=1`.
- JSON logs to stdout are the mock that R0.7 replaces; do not grow the logger into an exporter by hand ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).

## Working on it

- Roadmap entries ([ROADMAP.md](../../ROADMAP.md#r0-foundations)): R0.5 (real readiness), R0.7 (OpenTelemetry, `obs` Compose profile, latency histograms), R1.7 (`serve()` exposes the client's `requestIP`). Markers: `grep -rn "MOCK(" packages/obs/src`.
- Tests: `bun test packages/obs`. There are none yet; test the Hono app with `app.request(...)` and pass `every()` short intervals with explicit stops ([docs/testing.md#unit-tests](../../docs/testing.md#unit-tests)). Export against the `obs` profile is an integration test; verify it with `bun run signoz` ([docs/observability.md](../../docs/observability.md)). Unit tests run with `OTEL_SDK_DISABLED=true` or an in-memory exporter.
- `every()` logs and swallows errors so a periodic job never crashes its process; callers must not rely on a throw to stop it.
