# console

Operator UI for campaigns, data onboarding and reports (React, TanStack Router and Query, bundled
by Bun HTML imports; [ADR 0007](../../docs/adr/0007-bun-hono-react-tanstack.md)). See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps).

Roadmap: R0.5 (live service list), R0.8 (sign-in, Better Auth handler), R3.3 (deals, floors), R1.2 (Campaigns), R1.9 (Reports), R2.6 (pacing and revenue),
R5.3 (Onboarding) ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/api/services` | `{ services: [{ name, url, status: "unknown (mock)" }] }` for every service in `packages/config` |
| GET | `/*` | The UI: `/`, `/campaigns`, `/reports`, `/onboarding` |

## Run

From `apps/console` (setup: [docs/development.md](../../docs/development.md)). HMR is off, so
refresh the browser after edits (see `src/index.ts`).

```sh
bun run dev
curl localhost:3000/api/services
```

## Mocked

- `/api/services` does not probe `/readyz` (`MOCK(R0.5)` in `src/app.ts`).
- The Campaigns, Reports and Onboarding pages show sample rows and don't call the `packages/api` clients yet (`MOCK(R1.2)`, `MOCK(R1.9)`, `MOCK(R5.3)` in `src/pages/*.tsx`).
- How the console reaches the services (proxy or direct calls) is an open decision for R1.2's plan; there is no sign-in yet (R0.8).
