# 0007. Bun, Hono, TypeScript and React with TanStack

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

[ADR 0001](0001-bun-monorepo-with-pure-core.md) chose a Bun monorepo but left the web framework, the console's UI library and the API layer open. The first idea for the console was Vue. The team then settled on one stack: Bun, Hono, TypeScript, and React with TanStack.

We checked [Better-T-Stack](https://www.better-t-stack.dev/) first, because it scaffolds exactly this kind of stack (`bun create better-t-stack@latest`). Its default is TanStack Router, Hono, SQLite, Drizzle, Better Auth and Turborepo. It generates:
- `apps/web`: React and TanStack Router, built with Vite, with shadcn/ui primitives shared through `packages/ui`
- `apps/server`: Hono, with routes in `src/routers`
- `packages/config`, plus `packages/api`, `packages/auth` and `packages/db` (Drizzle) when those options are chosen
- a Varlock `.env.schema` per app, and `bun run --filter` scripts when no task runner is chosen.

Our layout has 15 apps, not one web app and one server app, and `CLAUDE.md` forbids Vite.

## Decision

- **Bun** is the runtime, package manager, test runner and bundler, with TypeScript. Exact versions are in the root [package.json](../../package.json).
- **Hono 5 for every HTTP service.** Every backend service uses `createService()` and `serve()` from `packages/obs`, which add `/healthz`, `/readyz` and request logs and serve the app with `Bun.serve({ fetch: app.fetch })`, so the `CLAUDE.md` rule "use `Bun.serve`, not express" still holds. `packages/obs` also provides `every()` for periodic jobs. The console is the exception: it uses `Bun.serve({ routes })` so the HTML import (`/*`) is bundled by Bun's dev server (HMR status: [capabilities Open risks](../capabilities.md#open-risks)), and forwards `/api/*`, `/healthz` and `/readyz` to its Hono app's `fetch`.
- **Control-plane API contracts are Hono routers in a new `packages/api`**, following Better-T-Stack. The owning apps (`campaign-api`, `reporting-api`, `onboarding`) mount them. The console gets typed clients through Hono RPC (`hc`) and calls them with TanStack Query (wired in [R1.2](../../ROADMAP.md#m1-direct-sold-loop)). No tRPC or oRPC. Validation uses Zod with `@hono/zod-validator`.
- **`apps/console`** is React 19 with TanStack Router (code-based routes) and TanStack Query, bundled with Bun HTML imports and served by `Bun.serve`. No Vite. File-based routing would need `@tanstack/router-cli` code generation, so it is deferred. TanStack Table can be added later for reports.
- **`packages/ui`** holds shared React components. shadcn/ui primitives come later; they need Tailwind through Bun's bundler plugin.
  - Later note (2026-12-11): shadcn/ui primitives were added on Tailwind v4 with `bun-plugin-tailwind`; Better Auth's hosting and tenant model are in [ADR 0011](0011-better-auth-for-control-plane.md).
- **Kept from the earlier design**, and matching Better-T-Stack: Drizzle for Postgres, Better Auth, Zod.
- **No Turborepo or Nx.** Scripts use `bun run --filter`, and shared versions are pinned in the root workspace catalog in [package.json](../../package.json).
- **We did not run the Better-T-Stack CLI** (so there is no `bts.jsonc`). We adopt its conventions instead. Env config stays in `packages/config` with `.env.example`.

| Better-T-Stack convention | Ours | |
|---|---|---|
| Hono, TanStack Router, Drizzle, Better Auth, Zod | Same | Adopted |
| `packages/api`, `packages/auth`, `packages/ui`, `packages/config`, `packages/db` | Same | Adopted |
| `apps/web` | `apps/console` | Diverged |
| `apps/server` | 14 single-purpose Hono services | Diverged |
| Vite | Bun HTML imports | Diverged |
| tRPC or oRPC | Hono RPC | Diverged |
| Turborepo by default (`bun run --filter` without an addon) | `bun run --filter` | Diverged from the default |
| Varlock `.env.schema` | `packages/config` and `.env.example` | Diverged (Varlock considered, not adopted for now) |

## Alternatives considered

| Option | Why not |
|---|---|
| Run the Better-T-Stack CLI as is | Generates one web and one server app, with Vite and Turborepo; we would delete more than we keep |
| Elysia | Bun-native and fast, but Hono is more portable: the same app also runs on Workers and Node.js |
| tRPC or oRPC | An extra layer. Hono RPC gives typed clients from the routers we already write. Revisit oRPC if partners need OpenAPI output |
| TanStack Start | SSR is not needed for an internal operator console |
| Vite | Forbidden by `CLAUDE.md`; Bun's bundler covers it |
| Vue | The original idea; dropped for React and TanStack |

## Consequences

- **Easier:** one language and one toolchain from hot path to console; typed console calls with no generated client; Better-T-Stack docs and examples mostly apply; any Hono app can move to another runtime.
- **Harder:** we maintain the Bun HTML-import console build ourselves, without Vite plugins; TanStack Router file-based routes need code generation outside Vite, so routes stay code-based for now; Tailwind and shadcn/ui need Bun's bundler plugin.
- **Risks** accepted with this stack: the new Hono 5 major (middleware and `hc` types may change), TanStack Router code generation without Vite, and Bun's isolated linker with packages that rely on hoisted dependencies. Their status, checks and fallbacks are tracked in [capabilities Open risks](../capabilities.md#open-risks).
- **Implementation status** is in the [README status callout](../../README.md) and [ROADMAP.md](../../ROADMAP.md), not here.
