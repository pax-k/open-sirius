# packages/ui: agent notes

The browser UI package for the console: shadcn/ui primitives on Tailwind v4 and a few compositions on them (`PageHeader`, `StatusBadge`, `DataTable`, `MockNotice`). Exports are in the [src/index.tsx](src/index.tsx) header.

## Rules here

- Browser-safe only: no Bun or Node APIs, no fetch, no service calls. Data comes in through props; the console fetches through the `packages/api` clients ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)).
- Never import an app. Only `apps/console` uses this package ([ADR 0001](../../docs/adr/0001-bun-monorepo-with-pure-core.md)).
- Stack per [ADR 0007](../../docs/adr/0007-bun-hono-react-tanstack.md): React and Tailwind through `bun-plugin-tailwind`, never Vite or a Tailwind config file ([ARCHITECTURE.md#shared-packages-for-http](../../ARCHITECTURE.md#shared-packages-for-http)).
- Every dependency a component imports is declared in this package.json from the root catalog (isolated linker, [CLAUDE.md](../../CLAUDE.md)). `shadcn add` may install packages at a version outside the catalog; move them to `"catalog:"`.
- `MockNotice` marks console pages whose data is still mocked. Remove its use on a page when the entry that replaces the data lands ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).

## Working on it

- Roadmap entries ([ROADMAP.md](../../ROADMAP.md)): R0.8 (sign-in page), R1.2, R1.9, R2.6, R5.3 (console pages). Markers: `grep -rn "MOCK(" packages/ui/src` (none; mocked pages are in `apps/console`).
- Tests: `bun test packages/ui`. There are none yet; keep logic in compositions small enough to unit-test as plain functions ([docs/testing.md](../../docs/testing.md)).
- Add a primitive from this folder with `bunx --bun shadcn@latest add <name>` ([components.json](components.json)). Then rewrite the generated `@/` imports to relative paths (typecheck runs from the root tsconfig, which has no `@/` alias; [tsconfig.json](tsconfig.json) is only for the CLI) and re-export it from `src/index.tsx`.
- Styles: the console imports `@open-sirius/ui/globals.css`. Tailwind runs from `apps/console/bunfig.toml` in dev and `apps/console/build.ts` for the compiled build; console HMR stays off.
