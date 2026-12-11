# packages/api: agent notes

The contract package for every control-plane HTTP API: Hono router factories, their Zod inputs and the typed `hc` clients the console calls. Exports and the routers each app mounts are in the [src/index.ts](src/index.ts) header.

## Rules here

- This is the home of control-plane HTTP API contracts. Change a route or its input here first, in the plan that agrees it, then update the mounting app and the console ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Routers are factories that take their store or data source as an argument. Keep I/O out of this package: the owning app (`campaign-api`, `reporting-api`, `onboarding`) passes real implementations in ([ARCHITECTURE.md#shared-packages-for-http](../../ARCHITECTURE.md#shared-packages-for-http)).
- Never import an app. The console reaches services only through the clients exported here, which keeps apps from importing other apps ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [ADR 0001](../../docs/adr/0001-bun-monorepo-with-pure-core.md)).
- Request schemas are local Zod objects until R0.6 moves them onto `packages/schema`. Do not add new event or canonical-model shapes here; those belong in `packages/schema`.
- `InMemoryCampaignStore` is a test double still in the main export. Do not add more in-memory stores to the main export; new doubles go in a `testing` export ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them), [docs/testing.md#test-doubles](../../docs/testing.md#test-doubles)).
- Session checks are not done here: from R0.8 the services use the session middleware from `packages/auth` ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).

## Working on it

- Roadmap entries that change it ([ROADMAP.md](../../ROADMAP.md)): R0.6, R1.1 (moves `InMemoryCampaignStore` to a `testing` export), R1.2, R1.9, R2.6, R3.3, R4.1, R5.1, R5.3. Markers: `grep -rn "MOCK(" packages/api/src`.
- Tests: `bun test packages/api`. There are none yet. A changed route needs a `*.contract.test.ts` here that both the mounting app and the console side run ([docs/testing.md#contract-tests](../../docs/testing.md#contract-tests)); routes are tested with `app.request(...)`, no server.
- The console's typed clients come from `ReturnType<typeof xRoutes>`. Keep each router a single chained `new Hono()...` expression, or the RPC types lose their routes.
- How the console reaches services (proxy or CORS) is an open decision settled in R1.2's plan ([ARCHITECTURE.md#shared-packages-for-http](../../ARCHITECTURE.md#shared-packages-for-http)).
