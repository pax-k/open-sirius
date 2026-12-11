/**
 * Query SigNoz from the command line: the fallback for agents without the SigNoz MCP server, and for
 * CI checks (docs/observability.md). Uses the v5 query API with a read-only service-account key.
 *
 *   bun run signoz services [--since 30m]
 *   bun run signoz slow <service> [--since 30m] [--limit 20]      slowest spans
 *   bun run signoz errors [service] [--since 30m] [--limit 20]    spans with has_error = true
 *   bun run signoz p99 <service> [--since 30m]                    p50/p99 and error count per operation
 *   bun run signoz trace <traceId>                                every span of one trace, as a tree
 *   bun run signoz logs <traceId>                                 logs carrying that trace_id
 *
 * Env: SIGNOZ_URL (default http://localhost:3301), SIGNOZ_API_KEY (required).
 */

const BASE = process.env.SIGNOZ_URL ?? "http://localhost:3301";
const KEY = process.env.SIGNOZ_API_KEY;

type Row = Record<string, unknown>;
type Field = { name: string; fieldContext?: "span" | "resource" | "attribute" | "log" };

const SPAN_FIELDS: Field[] = [
  { name: "service.name", fieldContext: "resource" },
  { name: "name", fieldContext: "span" },
  { name: "duration_nano", fieldContext: "span" },
  { name: "has_error", fieldContext: "span" },
  { name: "parent_span_id", fieldContext: "span" },
  { name: "status_message", fieldContext: "span" },
];

function usage(message?: string): never {
  if (message) console.error(message);
  console.error("usage: bun run signoz <services|slow|errors|p99|trace|logs> [arg] [--since 30m] [--limit 20]");
  process.exit(2);
}

/** Escapes a value for a SigNoz filter expression literal. */
function lit(value: string): string {
  return `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
}

function parseSince(value: string): number {
  const m = /^(\d+)(s|m|h|d)$/.exec(value);
  if (!m) usage(`bad --since ${value}; use e.g. 30m, 2h, 1d`);
  const unit = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "s" | "m" | "h" | "d"];
  return Number(m[1]) * unit;
}

async function query(
  requestType: "raw" | "scalar",
  spec: Record<string, unknown>,
  windowMs: number | "all",
): Promise<unknown> {
  if (!KEY) usage("SIGNOZ_API_KEY is not set: create a signoz-viewer service-account key (docs/observability.md).");
  const end = Date.now();
  // A trace_id lookup may use the widest window: SigNoz narrows it to the trace's own time range.
  const start = windowMs === "all" ? 1_000_000_000_000 : end - windowMs;
  const res = await fetch(`${BASE}/api/v5/query_range`, {
    method: "POST",
    headers: { "content-type": "application/json", "SIGNOZ-API-KEY": KEY },
    body: JSON.stringify({
      schemaVersion: "v1",
      start,
      end,
      requestType,
      compositeQuery: { queries: [{ type: "builder_query", spec: { name: "A", ...spec } }] },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`SigNoz ${res.status}: ${text.slice(0, 500)}`);
    process.exit(1);
  }
  return JSON.parse(text);
}

function rows(body: unknown): Row[] {
  const results = (body as { data?: { data?: { results?: { rows?: { data: Row }[] | null }[] | null } } })?.data?.data
    ?.results;
  return (results?.[0]?.rows ?? []).map((r) => r.data);
}

const ms = (nanos: unknown) => `${(Number(nanos) / 1e6).toFixed(1)} ms`;

function printSpans(list: Row[]) {
  if (list.length === 0) return console.log("no spans");
  for (const r of list) {
    const err = r.has_error ? `  ERROR ${r.status_message ?? ""}` : "";
    console.log(`${ms(r.duration_nano).padStart(10)}  ${r["service.name"]}  ${r.name}  trace=${r.trace_id}${err}`);
  }
}

const [cmd, ...argv] = Bun.argv.slice(2);
const flags = new Map<string, string>();
let arg: string | undefined;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a.startsWith("--")) {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) usage(`${a} needs a value`);
    flags.set(a.slice(2), value);
    i++;
  } else if (arg === undefined) arg = a;
  else usage(`unexpected argument ${a}`);
}
const since = parseSince(flags.get("since") ?? "30m");
const limit = Number(flags.get("limit") ?? 20);
if (!Number.isInteger(limit) || limit < 1 || limit > 1000) usage("--limit must be an integer from 1 to 1000");

switch (cmd) {
  case "services": {
    const body = await query(
      "scalar",
      {
        signal: "traces",
        filter: { expression: "isEntryPoint = true" },
        aggregations: [{ expression: "count()" }, { expression: "p99(duration_nano)" }, { expression: "countIf(has_error = true)" }],
        groupBy: [{ name: "service.name", fieldContext: "resource" }],
      },
      since,
    );
    console.log(JSON.stringify((body as { data?: unknown }).data ?? body, null, 2));
    break;
  }
  case "slow": {
    if (!arg) usage("slow needs a service name");
    const body = await query(
      "raw",
      {
        signal: "traces",
        filter: { expression: `service.name = ${lit(arg)}` },
        order: [{ key: { name: "duration_nano", fieldContext: "span" }, direction: "desc" }],
        selectFields: SPAN_FIELDS,
        limit,
      },
      since,
    );
    printSpans(rows(body));
    break;
  }
  case "errors": {
    const filter = arg ? `has_error = true AND service.name = ${lit(arg)}` : "has_error = true";
    const body = await query(
      "raw",
      {
        signal: "traces",
        filter: { expression: filter },
        order: [{ key: { name: "timestamp" }, direction: "desc" }],
        selectFields: SPAN_FIELDS,
        limit,
      },
      since,
    );
    printSpans(rows(body));
    break;
  }
  case "p99": {
    if (!arg) usage("p99 needs a service name");
    const body = await query(
      "scalar",
      {
        signal: "traces",
        filter: { expression: `service.name = ${lit(arg)}` },
        aggregations: [
          { expression: "count()" },
          { expression: "p50(duration_nano)" },
          { expression: "p99(duration_nano)" },
          { expression: "countIf(has_error = true)" },
        ],
        groupBy: [{ name: "name", fieldContext: "span" }],
      },
      since,
    );
    console.log(JSON.stringify((body as { data?: unknown }).data ?? body, null, 2));
    break;
  }
  case "trace": {
    if (!arg) usage("trace needs a trace id");
    const body = await query(
      "raw",
      { signal: "traces", filter: { expression: `trace_id = ${lit(arg)}` }, selectFields: SPAN_FIELDS, limit: 1000 },
      "all",
    );
    const spans = rows(body);
    if (spans.length === 0) {
      console.log("no spans (sampled out, not exported yet, or wrong id)");
      break;
    }
    const children = new Map<string, Row[]>();
    for (const s of spans) {
      const parent = String(s.parent_span_id ?? "");
      children.set(parent, [...(children.get(parent) ?? []), s]);
    }
    const ids = new Set(spans.map((s) => String(s.span_id)));
    const roots = spans.filter((s) => !ids.has(String(s.parent_span_id ?? "")));
    const walk = (s: Row, depth: number) => {
      const err = s.has_error ? `  ERROR ${s.status_message ?? ""}` : "";
      console.log(`${"  ".repeat(depth)}${s["service.name"]}  ${s.name}  ${ms(s.duration_nano)}${err}`);
      for (const c of children.get(String(s.span_id)) ?? []) walk(c, depth + 1);
    };
    for (const r of roots) walk(r, 0);
    break;
  }
  case "logs": {
    if (!arg) usage("logs needs a trace id");
    const body = await query(
      "raw",
      {
        signal: "logs",
        filter: { expression: `trace_id = ${lit(arg)}` },
        order: [{ key: { name: "timestamp" }, direction: "asc" }],
        limit: 500,
      },
      "all",
    );
    for (const r of rows(body)) console.log(JSON.stringify(r));
    break;
  }
  default:
    usage();
}
