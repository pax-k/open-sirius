# Contract: `@open-sirius/obs` telemetry API

- **Home:** `packages/obs` (constitution V, row "Anything else": the provider's package).
  `src/index.ts` for production exports, `src/testing.ts` as the `./testing` export for the test
  double. A task moves this draft there (as TSDoc on the exports) and docs link to the package.
- **Consumers:** every backend app through `createService()` and `serve()`; later entries' code
  (R0.2/R1.7 Kafka wrapper, R1.4 snapshot Worker, R1.5 decision steps, R3.1 DSP fan-out, R4.2 SSAI).
- **Design choice:** [research.md R11–R13](../research.md#r11-design-it-twice-the-packagesobs-telemetry-api).
- **Contract tests:** `packages/obs/src/trace-carrier.contract.test.ts` exports
  `traceCarrierContract(inject, extract)` checks (round trip with string and byte values, parent/child,
  no baggage) that a Kafka wrapper runs on its side.

## Unchanged exports (signatures kept)

```ts
export interface Logger { debug, info, warn, error: (msg: string, fields?: Record<string, unknown>) => void }
export function logger(service: string): Logger;
export interface ServiceOptions { isReady?: () => boolean }
export function createService(service: string, options?: ServiceOptions): { app: Hono; log: Logger };
export function serve(app: { fetch(req: Request): Response | Promise<Response> }, port: number, log: Logger): Server;
export function every(ms: number, fn: () => unknown | Promise<unknown>, log: Logger): () => void;
```

Behavior changes (no signature change):

| Export | New behavior |
|---|---|
| `logger()` | stdout JSON gains `trace_id` and `span_id` when a span is active; each record is also emitted through the OTel logs API; fields and message are redacted ([conventions](telemetry-conventions.md#redaction)) |
| `createService()` | first call in a process initialises telemetry from the environment (idempotent; later calls reuse it); installs, in order: the `@hono/otel` server-span middleware (skipping `/healthz`, `/readyz`), the access log (sampled or ≥ 500 only), the health routes, and `onError` (records an unrecorded error once; returns `HTTPException.getResponse()` or `500 Internal Server Error`) |
| `serve()` | also handles SIGTERM and SIGINT: `server.stop()`, `shutdownTelemetry(5000)`, exit 0 |

Apps MUST NOT set `app.onError` themselves (use `HTTPException`); the exception-once rule depends on
it.

## New production exports

```ts
import type { Attributes, Span, SpanKind } from "@opentelemetry/api";
import type { Deadline } from "@open-sirius/deadline";
export type { Attributes, Span } from "@opentelemetry/api"; // apps never import OTel directly
export { SpanKind } from "@opentelemetry/api";

/** Runs fn in a child span of the active one. Ends the span on every path. On throw: status ERROR,
 *  exception recorded once (marked as recorded), rethrown. */
export function withSpan<T>(
  name: string,
  fn: (span: Span) => T | Promise<T>,
  options?: { attributes?: Attributes; kind?: SpanKind },
): Promise<T>;

/** Records an error that was handled (not rethrown) on the active span, once, with status ERROR
 *  when `setError` is true (default false: a handled error does not fail the request span). */
export function recordError(err: unknown, options?: { setError?: boolean }): void;

/** fetch with a CLIENT span, `traceparent` injected and, with `deadline`, `x-deadline-ms` sent and the
 *  call aborted at deadline.budgetFor(timeoutMs ?? remaining, marginMs ?? 5). Remaining 0 → throws
 *  TimeoutError (packages/deadline) without sending. 5xx or a thrown error → span ERROR; 4xx → not. */
export function tracedFetch(
  input: string | URL,
  init?: RequestInit & { deadline?: Deadline; timeoutMs?: number; marginMs?: number; spanName?: string },
): Promise<Response>;

/** Header carrier for Kafka messages and Worker messages. */
export type TraceCarrier = Record<string, string | Uint8Array | ReadonlyArray<string | Uint8Array> | undefined>;
/** Writes `traceparent` (and `tracestate` when present) for the active context into `carrier`. */
export function injectTraceContext(carrier: Record<string, string>): void;
/** Reads a carrier written by injectTraceContext (string or byte values). */
export function extractTraceContext(carrier: TraceCarrier): import("@opentelemetry/api").Context;

/** PRODUCER span `send <topic>`; fn receives the headers to attach to the message. */
export function withProducerSpan<T>(topic: string, fn: (headers: Record<string, string>, span: Span) => T | Promise<T>): Promise<T>;
/** CONSUMER span `process <topic>`, a child of the producer's context taken from headers. */
export function withConsumerSpan<T>(topic: string, headers: TraceCarrier, fn: (span: Span) => T | Promise<T>): Promise<T>;

/** IDs of the active span, for logs and for printing a trace ID to a person or agent. */
export function currentTraceIds(): { trace_id?: string; span_id?: string };

/** Flushes and shuts down telemetry within timeoutMs. Called by serve() and the console on SIGTERM;
 *  never per request. Safe to call when telemetry is disabled or not initialised. */
export function shutdownTelemetry(timeoutMs?: number): Promise<void>;

/** Budget catalog; ids, names and boundaries in telemetry-conventions.md. */
export type BudgetId =
  | "direct_sold_decision" | "rtb_decision" | "beacon"
  | "ssai_decision" | "campaign_change_to_live" | "impression_to_report";
export interface Budget {
  readonly id: BudgetId;
  /** The `Path` cell of the ARCHITECTURE.md Latency budgets row it measures, verbatim. */
  readonly row: string;
  readonly metric: string;            // e.g. "sirius.budget.direct_sold_decision.duration"
  readonly unit: "s";
  readonly thresholdSeconds: number | null; // null when the budget is per request (RTB tmax, SSAI lead time)
  readonly boundaries: readonly number[];   // ascending; includes thresholdSeconds when not null
  readonly recordedBy: string;        // roadmap entry, e.g. "R0.7"
}
export const BUDGETS: Readonly<Record<BudgetId, Budget>>;

/** Hono route middleware: records the route's duration (handler included) into the budget histogram,
 *  with attribute outcome = ok | client_error | server_error. */
export function measureBudget(id: BudgetId): import("hono").MiddlewareHandler;
/** For non-HTTP rows (campaign change → live, impression → report). */
export function recordBudget(id: BudgetId, seconds: number, attributes?: { outcome?: "ok" | "client_error" | "server_error" }): void;

/** The public ingress apps (constitution "Hot path"); they re-apply the ratio to remote parents
 *  unless OBS_TRUST_INBOUND_TRACEPARENT=1. */
export const PUBLIC_INGRESS_SERVICES: readonly ["ad-server", "rtb-gateway", "tracker"];

/** The value that replaces redacted data. */
export const REDACTED = "[redacted]";
```

## `@open-sirius/obs/testing` (test double, never imported by production code)

```ts
import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import type { ReadableLogRecord } from "@opentelemetry/sdk-logs";

export interface InMemoryTelemetry {
  spans(): ReadableSpan[];        // finished spans, after redaction
  logs(): ReadableLogRecord[];    // emitted log records, after redaction
  /** Collects metrics now and returns data points by metric name. */
  metrics(): Promise<Map<string, { attributes: Record<string, unknown>; count: number; sum: number; buckets?: { boundaries: number[]; counts: number[] } }[]>>;
  reset(): void;                  // clears collected data between tests
  /** Restores the no-op global providers. */
  uninstall(): Promise<void>;
}

/** Installs real providers with in-memory exporters (synchronous span/log processors, a manual
 *  metric reader) and the same sampler, propagator and redaction as production, regardless of
 *  OTEL_SDK_DISABLED. Options override the environment for sampler tests. */
export function useInMemoryTelemetry(options?: {
  service?: string;                   // default "test"
  environment?: string;               // default "local"
  sampler?: string; samplerArg?: string;
  trustInboundTraceparent?: boolean;
}): InMemoryTelemetry;
```

## Errors

- Helpers never throw because of telemetry. With telemetry disabled they run `fn` and return its
  result; `tracedFetch` still injects nothing and still enforces the deadline.
- Configuration problems (invalid sampler, ratio) never throw: one warning, then defaults.
- `tracedFetch` throws the same errors `fetch` throws, plus `TimeoutError` from `packages/deadline`
  when the budget is 0 or the abort fires.
