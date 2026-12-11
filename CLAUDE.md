# open-sirius

An open-source, AdsWizz-style audio ad platform: a Bun monorepo with 15 apps (`apps/*`) and 17
packages (`packages/*`). Everything is **scaffolded with mocks**. Real behavior is built one
roadmap entry at a time with GitHub Spec Kit.

## Before you change anything

1. Read the [constitution](.specify/memory/constitution.md). Every MUST in it is a gate:
   `/speckit-analyze` reports a violation as CRITICAL.
2. Make sure the repository is under git (the first commit is a manual step before R0.1).
3. Find the [ROADMAP.md](ROADMAP.md) entry the work belongs to (`R1.7` and so on). Work that
   matches no entry needs a new entry first; don't build it on the side.
4. Read the [ARCHITECTURE.md](ARCHITECTURE.md) sections and ADRs the entry links to.
5. Read the `CLAUDE.md` in each app or package you touch: it lists the rules that apply there.

## Spec Kit workflow

One roadmap entry = one feature = one folder under `specs/NNN-short-name/`.

1. `/speckit-specify R1.7: <the entry's intent and scope>`. The ID goes first.
2. Optional: `/speckit-clarify` to settle open questions in the spec.
3. `/speckit-plan`. State the latency budget for per-request code and the failure behavior of
   every new dependency. Draft new contracts in `contracts/`, then move them to their home package.
   Delete the template's Complexity Tracking section: the constitution allows no exceptions. Specs
   for infrastructure or tooling entries may name the technology their roadmap entry names.
   Apply the `build-right-engineering-principles` skill to the plan's boundaries and contracts
   (Design It Twice for a new contract in a Principle V home).
4. `/speckit-tasks`, then `/speckit-analyze`. Fix every CRITICAL issue before going on.
5. `/speckit-implement`, then `/speckit-converge` until it finds nothing left. Review the result
   with the `build-right-engineering-principles` checklist.
6. In ROADMAP.md, set the entry's **Spec** column and **Status** (`in-progress`, then `done`), and
   run `bun run roadmap:graph`.

Remove every `// MOCK(Rx.y)` marker for the entry you implement. Never add new mock behavior to
production code (`apps/sim` and test doubles are the exceptions). Specs are living: when behavior
changes, edit `spec.md` first and regenerate the plan and tasks. Durable design changes go into
ARCHITECTURE.md or a new ADR ([template](docs/adr/template.md)).

## Rules that are easy to break

- **Hot path** (`ad-server`, `rtb-gateway`, `tracker`): per request, no Postgres, ClickHouse or LLM
  calls (constitution I lists what is allowed).
- **Count from clean impressions.** Spend, caps, billing and `burl` never come from decisions or
  auction wins.
- **One writer per piece of state.** Check the
  [State and counters](ARCHITECTURE.md#state-and-counters) and
  [Kafka topics](ARCHITECTURE.md#kafka-topics) tables before writing anything shared, and add a
  row when you add state.
- **Pure packages** (`decisioning`, `pacing`, `identity`): no I/O in `src`. Apps import packages;
  packages never import apps; apps never import other apps.
- **Contracts have one home** (table in constitution Principle V). Import them; don't copy them.
- **Money** is integer micros (`Micros` in `packages/schema`, [ADR 0010](docs/adr/0010-money-as-integer-micros.md)).
- **Auth:** the control plane signs in with Better Auth from R0.8 ([ADR 0011](docs/adr/0011-better-auth-for-control-plane.md));
  until then `campaign-api` writes take the `Bearer dev` mock. The hot path never calls auth.
- **UI:** console components are shadcn/ui in `packages/ui` (Tailwind v4 via `bun-plugin-tailwind`).
  Add one with `bunx --bun shadcn@latest add <name>` from `packages/ui`, then make its imports
  relative and export it from `src/index.tsx`. Build the console with its `build.ts`; the CLI
  `bun build` skips the Tailwind plugin.
- **Observability:** apps never configure OpenTelemetry; `packages/obs` does ([Observability](ARCHITECTURE.md#observability),
  R0.7). Record an exception once, where it is handled; never export listener IDs, IPs, device IDs or
  tokens (spans, exception messages, logs). After changing per-request code, check its trace and p99 in SigNoz through the
  `signoz` MCP server or `bun run signoz` ([docs/observability.md](docs/observability.md)) and
  report the trace ID.
- **Console HMR stays off** (`development.hmr: false` in `apps/console/src/index.ts`) until the
  TanStack Router risk in [capabilities.md](docs/capabilities.md#open-risks) is cleared.
- **Isolated linker:** every workspace declares each dependency it imports. Shared versions come
  from the root `package.json` catalog (`"hono": "catalog:"`, `"@open-sirius/x": "workspace:*"`).

## Commands

```bash
bun install
bun run typecheck
bun test                    # unit tests only, no infrastructure
bun run infra:up            # Compose `core` profile
bun run dev:loop            # ad-server, tracker and console (mocks)
bun run listen              # one fake listener requests an ad
bun run infra:obs           # SigNoz: UI :3301, OTLP :4318, MCP :8000 (docs/observability.md)
bun run signoz slow <app>   # slowest spans; also errors, p99, trace <id>, logs <id>
bun run roadmap:graph       # regenerate the ROADMAP.md dependency graph
```

Setup, ports, environment and Compose profiles: [docs/development.md](docs/development.md).
Kinds of tests and how to write them: [docs/testing.md](docs/testing.md).

When stopping a dev server, kill it by its PID or task, never every process on a port
(`lsof -ti` also matches clients). To find a listener: `lsof -nP -iTCP:<port> -sTCP:LISTEN`.

## Where each fact lives

Change a fact in its home and link to it from everywhere else. Don't copy tables between docs.

| Fact | Home |
|---|---|
| Design: services, state, flows, failure policy, latency budgets, data, domain model, infrastructure | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Rules and gates | [constitution](.specify/memory/constitution.md) |
| What gets built, in what order, status | [ROADMAP.md](ROADMAP.md) |
| Why each decision was made; stack choices | [docs/adr/](docs/adr/README.md) |
| Features, limits, capacity, open risks | [docs/capabilities.md](docs/capabilities.md) |
| Comparison with AdsWizz: which roadmap entry covers each capability | [docs/adswizz-gap-map.md](docs/adswizz-gap-map.md) |
| Commands, scripts, dependency versions | `package.json` |
| Ports | `packages/config` |
| Setup and local infrastructure | [docs/development.md](docs/development.md) |
| Testing | [docs/testing.md](docs/testing.md) |
| Running SigNoz and reading traces | [docs/observability.md](docs/observability.md) |
| Terms; standards and their status | [glossary](docs/domain/glossary.md), [standards](docs/domain/standards.md) |
| An app's endpoints today | its `README.md` |
| Rules for one app or package | its `CLAUDE.md` |
| Engineering principles for design and review | [build-right-engineering-principles](.claude/skills/build-right-engineering-principles/SKILL.md) skill |

## Bun

Use Bun instead of Node.js everywhere.

- `bun <file>` instead of `node` or `ts-node`; `bun test` instead of Jest or Vitest; `bun build`
  instead of webpack or esbuild; `bun install`, `bun run`, `bunx` instead of npm, yarn, pnpm or npx.
- Bun loads `.env` automatically, so don't use dotenv.
- APIs: `Bun.serve()` (no Express), `Bun.sql` for Postgres (no `pg` or `postgres.js`), `Bun.redis`
  for Valkey (no `ioredis`), built-in `WebSocket` (no `ws`), `Bun.file` instead of
  `node:fs` read and write, `` Bun.$`cmd` `` instead of execa.
- Backend services are Hono apps served with `Bun.serve({ fetch: app.fetch })` through
  `createService()` and `serve()` in `packages/obs`.
- Frontend: HTML imports with `Bun.serve({ routes })`, never Vite; Tailwind through
  `bun-plugin-tailwind` (`apps/console/bunfig.toml`). HTML can import `.tsx` and
  stylesheets directly, and Bun bundles them. The console serves `/*` from its HTML import and
  forwards `/api/*`, `/healthz` and `/readyz` to its Hono app.
- Tests use `bun:test`: `import { test, expect } from "bun:test"`.
- Bun API docs: `node_modules/.bun/bun-types@*/node_modules/bun-types/docs/` (isolated linker), or
  https://bun.com/docs.
