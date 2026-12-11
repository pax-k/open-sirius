# packages/config: agent notes

The adapter package for typed env config and the home of every service's default port. Exports (`PORTS`, `env`, `envInt`, `servicePort`, `serviceUrl`) are in the [src/index.ts](src/index.ts) header.

## Rules here

- Ports live here and nowhere else. Other docs and apps link to or import `PORTS`; never copy port numbers into code or docs ([CLAUDE.md](../../CLAUDE.md), [docs/development.md#ports](../../docs/development.md#ports)).
- Read env only through these helpers, and read it at startup, never per request on the hot path ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- Service config and secrets (DSP endpoints, signing keys, trusted callers) come from env or files, not from Postgres or Valkey ([constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Bun loads `.env` automatically; do not add dotenv. Document a new variable in `.env.example` and [docs/development.md#environment](../../docs/development.md#environment).
- This package imports nothing from the workspace. Keep it that way so every app can depend on it ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)).

## Working on it

- It has no roadmap entry of its own; entries add the settings they read (for example R3.1's DSP endpoints) ([ROADMAP.md](../../ROADMAP.md)). Markers: `grep -rn "MOCK(" packages/config/src` (none today).
- Tests: `bun test packages/config`. There are none yet; unit tests set `process.env` and restore it afterwards ([docs/testing.md#unit-tests](../../docs/testing.md#unit-tests)).
- A new app needs a `PORTS` entry, which also adds it to `SERVICES` and the `<SERVICE>_PORT` and `<SERVICE>_URL` overrides.
