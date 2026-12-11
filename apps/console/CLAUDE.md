# console: agent notes

The operator UI, a control-plane app: a React app (TanStack Router and Query) bundled by Bun HTML imports, with a small Hono app for `/api/*`. Endpoints, pages and what is mocked are in [README.md](README.md).

## Rules here

- HMR stays off (`development.hmr: false` in `src/index.ts`) until the TanStack Router risk in [capabilities.md](../../docs/capabilities.md#open-risks) is cleared. Refresh the browser after edits; `bun --hot` only reloads the server.
- The console never imports another app. It calls `campaign-api`, `reporting-api` and `onboarding` only through the typed Hono RPC clients in `packages/api`; probes of `/healthz` and `/readyz` are the only exception ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)). How it reaches the services (proxy or direct) is decided in R1.2's plan ([ARCHITECTURE.md](../../ARCHITECTURE.md#shared-packages-for-http)).
- UI building blocks come from `@open-sirius/ui` (shadcn/ui on Tailwind v4). Add a primitive in `packages/ui`, not here.
- From R0.8, the console hosts the Better Auth handler at `/api/auth/*` and is the only writer of the auth tables; other apps only read sessions ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md), [State and counters](../../ARCHITECTURE.md#state-and-counters)).
- The console writes no other state ([Apps](../../ARCHITECTURE.md#apps)).

## Working on it

- Roadmap entries: R0.5 (live service list), R0.8 (sign-in), R1.2 (Campaigns), R1.9 (Reports), R2.6 (pacing and revenue), R3.3 (deals and floors), R5.3 (Onboarding) in [ROADMAP.md](../../ROADMAP.md). Markers: `grep -rn "MOCK(" apps/console/src`.
- Tests: `bun test apps/console`. `src/app.test.ts` covers the Hono app through `app.request(...)`; the React pages have no tests yet ([docs/testing.md](../../docs/testing.md)).
- Tailwind runs through `bun-plugin-tailwind`: `bunfig.toml` (`[serve.static]`) for the dev server, `build.ts` for the compiled build, because the CLI `bun build` skips bunfig plugins. Use `bun run build`, never `bun build src/index.ts` directly.
- The server uses `Bun.serve({ routes })` for the HTML import and forwards `/api/*`, `/healthz` and `/readyz` to the Hono app; add new API routes in `src/app.ts`, then a matching entry in `routes` if the path is outside `/api/*`.
- Pages are code-based TanStack routes in `src/router.tsx` (file-based routes need a Vite plugin; see the open risks).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
