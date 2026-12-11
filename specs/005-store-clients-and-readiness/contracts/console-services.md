# Contract: console service list (`GET /api/services`)

- **Home:** `apps/console` (`src/app.ts` exports `ServicesResponse`; the console's own UI is the only
  consumer, so it is not a `packages/api` control-plane API). Constitution IV allows the console to probe
  `/healthz` and `/readyz` directly.
- **Provider:** the console's Hono app. **Consumer:** `src/pages/overview.tsx`.
- **Reads:** [readiness.md](readiness.md) `ReadinessResponse` from each service.
- **Choice and alternatives:** [research.md R9](../research.md#r9-console-service-list).

```ts
export type ServiceStatus = "ready" | "not-ready" | "unreachable";

export interface ServiceInfo {
  name: ServiceName;          // every entry of SERVICES in packages/config, in that order
  url: string;                // serviceUrl(name)
  status: ServiceStatus;
  /** Names of checks with ok: false (not-ready only); [] otherwise. */
  failingChecks: string[];
  /** ISO 8601 time this probe finished. */
  probedAt: string;
}

export interface ServicesResponse {
  services: ServiceInfo[];
}
```

## Probe rules

- One `GET ${serviceUrl(name)}/readyz` per service, all concurrent, each with a 1 s limit and
  `redirect: "manual"`. Only addresses from `packages/config`; nothing from the request is used.
- 200 or 503 whose JSON body is a `ReadinessResponse` → `ready` if `ready` is true, else `not-ready` with
  `failingChecks`. A 503 with no failing check means the app's own flag is false (shown as "not ready").
- Anything else (network error, timeout, 3xx, other status, body not JSON, wrong shape) → `unreachable`.
- Always 200 with the full list; the endpoint itself never fails because a service is down.

## Examples

```json
{ "services": [
  { "name": "console", "url": "http://localhost:3000", "status": "ready", "failingChecks": [], "probedAt": "2026-12-11T10:00:00.010Z" },
  { "name": "billing", "url": "http://localhost:4013", "status": "not-ready", "failingChecks": ["clickhouse"], "probedAt": "2026-12-11T10:00:00.012Z" },
  { "name": "tracker", "url": "http://localhost:4002", "status": "unreachable", "failingChecks": [], "probedAt": "2026-12-11T10:00:01.001Z" }
] }
```

## UI

The Overview page shows columns name, url, status, failing checks; refetches every 5 s; no mock notice.
