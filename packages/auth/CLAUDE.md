# packages/auth: agent notes

The adapter package for control-plane authentication: today a dev-token mock, from R0.8 the Better Auth config and a Hono session middleware. Exports are in the [src/index.ts](src/index.ts) header; the design is [ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md).

## Rules here

- The Better Auth config is a factory that takes its database. Importing this package does no I/O, so tests can pass an in-memory adapter ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).
- `console` hosts the Better Auth handler at `/api/auth/*` and is the only writer of the auth tables. `campaign-api`, `reporting-api` and `onboarding` only check sessions with this package's middleware; they never issue them ([ARCHITECTURE.md#state-and-counters](../../ARCHITECTURE.md#state-and-counters), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Session checks answer 401 with no session and 403 when the role or organization (tenant) does not match. Roles are `admin`, `ad-ops` and `advertiser` ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).
- The hot path (`ad-server`, `rtb-gateway`, `tracker`) never imports this package or calls auth ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- The `Bearer dev` token is existing mock behavior. Calling it is allowed; extending it is not, and its marker stays until R0.8 replaces it ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).
- The in-memory session double that R0.8 adds goes in a `testing` export, never the main export ([docs/testing.md#test-doubles](../../docs/testing.md#test-doubles)).

## Working on it

- Roadmap entry that changes it: R0.8 in [ROADMAP.md](../../ROADMAP.md#r0-foundations) (needs R0.3 for Drizzle on Postgres). SSO/OIDC and service-to-service auth are R11.7 (post-MVP). Markers: `grep -rn "MOCK(" packages/auth/src`.
- Tests: `bun test packages/auth`. There are none yet. Unit-test the middleware with the in-memory adapter; anything that reads real auth tables is a `*.integration.test.ts` ([docs/testing.md](../../docs/testing.md)).
- Add `better-auth` through the root catalog and declare it in this package.json (isolated linker). Today only `campaign-api` imports this package.
