# Contract: readiness (`/readyz` and the `Readiness` handle)

- **Home:** `packages/obs` (it defines the shared `/healthz` and `/readyz` routes; constitution V
  "Anything else: the provider's package"). Tasks move this draft into `packages/obs/src/readiness.ts`,
  re-exported from `src/index.ts`; afterwards the code and its TSDoc are authoritative.
- **Providers:** every app, through `createService()`.
- **Consumers:** the console's service list ([console-services.md](console-services.md)); orchestrators
  and people with `curl`; `packages/stores`, whose checks implement `ReadinessCheck`.
- **Choice and alternatives:** [research.md R7 and D2](../research.md#d2-readiness-contract-home-packagesobs).
- **Contract test:** `packages/obs/src/readiness.test.ts` (state machine and HTTP shape);
  `readinessCheckContract` in `@open-sirius/stores/testing` for check implementations.

## TypeScript surface (`@open-sirius/obs`)

```ts
/** Why a check is not passing. "pending": no completed result yet. */
export type ReadinessReason = "pending" | "timeout" | "unavailable" | "auth" | "missing" | "error";

/**
 * Resolves when the store is reachable. Rejects otherwise; if the rejection value has a `reason`
 * property that is a ReadinessReason other than "pending", that reason is reported, else "error".
 * Must stop work when `signal` aborts. Must never include credentials in its error message.
 */
export type ReadinessCheck = (signal: AbortSignal) => Promise<void>;

export interface CheckResult {
  readonly ok: boolean;
  /** Present when ok is false. */
  readonly reason?: ReadinessReason;
  /** ISO 8601 time the latest result completed; null while pending. */
  readonly checkedAt: string | null;
}

export interface ReadinessResponse {
  readonly service: string;
  readonly ready: boolean;
  /** One entry per watched check, by name. Empty when the app watches none. */
  readonly checks: Readonly<Record<string, CheckResult>>;
}

export interface WatchOptions {
  intervalMs?: number; // default 5_000, must be > timeoutMs
  timeoutMs?: number;  // default 2_000, per check
}

export interface Readiness {
  /**
   * Starts the first round at once, then one round every intervalMs. A round runs all checks
   * concurrently, each aborted at timeoutMs; a round never starts while the previous one runs.
   * Returns stop(), which is idempotent and aborts an in-flight round. Throws if already watching.
   * Check names must match ^[a-z][a-z0-9-]*$.
   */
  watch(checks: Readonly<Record<string, ReadinessCheck>>, options?: WatchOptions): () => void;
  /** Runs one round now (or joins the in-flight one) and resolves when it completes. */
  checkNow(): Promise<void>;
  /** The response /readyz would send now. Pure read of cached state. */
  state(): ReadinessResponse;
}

export interface ServiceOptions {
  /** In-memory flag, e.g. "snapshot loaded" (R1.4) or producer.isReady() (R1.7). Default: () => true. */
  isReady?: () => boolean;
}

export function createService(service: string, options?: ServiceOptions): {
  app: Hono;      // unchanged routes and middleware
  log: Logger;    // unchanged
  readiness: Readiness; // new
};
```

`ready` = `isReady()` AND every watched check's latest result has `ok: true`. With nothing watched and
no flag, `ready` is `true`.

## HTTP: `GET /readyz`

- No I/O: it serialises `readiness.state()`.
- 200 when `ready`, 503 otherwise. `content-type: application/json`.
- Not logged by the request middleware (unchanged).

```json
{ "service": "billing", "ready": true,
  "checks": { "postgres": { "ok": true, "checkedAt": "2026-12-11T10:00:00.000Z" },
              "clickhouse": { "ok": true, "checkedAt": "2026-12-11T10:00:00.004Z" } } }
```

```json
{ "service": "billing", "ready": false,
  "checks": { "postgres": { "ok": true, "checkedAt": "2026-12-11T10:00:05.000Z" },
              "clickhouse": { "ok": false, "reason": "timeout", "checkedAt": "2026-12-11T10:00:07.001Z" } } }
```

```json
{ "service": "billing", "ready": false,
  "checks": { "postgres": { "ok": false, "reason": "pending", "checkedAt": null },
              "clickhouse": { "ok": false, "reason": "pending", "checkedAt": null } } }
```

```json
{ "service": "ssai-stitcher", "ready": true, "checks": {} }
```

Invalid (never produced): a `ready: true` body with a failing check; a body with an address, user name,
password or raw error message; a check entry with `ok: false` and no `reason`.

Compatibility: existing consumers that read only `service` and `ready` and the status code keep working.

## Logging

On each transition of a check (pending→ok, pending→failed, ok→failed, failed→ok, and a change of
failure reason) one log line: `warn` "readiness check failed" `{ check, reason, error }` (error is the
redacted message) or `info` "readiness check passed" `{ check }`. Nothing on unchanged results.
