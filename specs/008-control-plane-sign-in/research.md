# Research: Control-plane sign-in (R0.8)

Phase 0 of [plan.md](plan.md). Each item: decision, rationale, alternatives. "**Verify**" marks a fact
the implementation must confirm in a test before relying on it; each has a task.

## R1. Better Auth version and import paths

- **Decision:** `better-auth` `^1.7.30` (npm `latest` dist-tag, published 2026-12-07; 1.8 is in beta)
  in the root catalog, declared by `packages/auth` and `apps/console` (browser client). Import the
  adapters through the package's own subpaths so one dependency covers them under the isolated
  linker: `better-auth/adapters/drizzle` (re-exports `@better-auth/drizzle-adapter` 1.7.30) and
  `better-auth/adapters/memory`; plugins from `better-auth/plugins` (`admin`, `organization`) and
  `better-auth/plugins/access` (`createAccessControl`); browser client from `better-auth/react` and
  `better-auth/client/plugins` (`adminClient`, `organizationClient`); `getAuthTables` from
  `better-auth/db` for the drift check. Schema CLI: the `auth` package (`bunx auth@1.7.30 generate`),
  which replaced `@better-auth/cli` (stuck at 1.4.21).
- **Compatibility:** peer `drizzle-orm ^0.45.2 || >=1.0.0-rc.1` matches R0.3's 0.45.x; peers `pg`,
  `mysql2`, `drizzle-kit` and `react` are optional, so nothing pulls in `pg` (R0.3's boundary check
  stays green). Hard dependencies include `kysely`, `jose`, `@noble/*`, `@better-auth/telemetry`.
- **Telemetry:** set `telemetry: { enabled: false }` explicitly in the shared options, so no process
  sends usage data anywhere.
- **Alternatives:** 1.8 beta (not stable); `@better-auth/drizzle-adapter` as a direct dependency
  (a second declaration for the same code).

## R2. Shared options (one function, two factories)

- **Decision:** an internal `authOptions(settings, adapter)` in `packages/auth/src/options.ts` builds
  everything both sides must agree on:
  - `baseURL` (the console's public URL, `BETTER_AUTH_URL`) and `secret` (`BETTER_AUTH_SECRET`, at least
    32 characters, checked by the factories with an error naming the setting, never its value). The
    base URL decides the cookie name and its `Secure` flag (`__Secure-` prefix on https), so services
    MUST receive the same value as the console.
  - `basePath: "/api/auth"`, `advanced.cookiePrefix: "sirius"` (cookie `sirius.session_token`),
    HTTP-only and SameSite=Lax (Better Auth defaults).
  - `emailAndPassword: { enabled: true, disableSignUp: true, requireEmailVerification: false,
    minPasswordLength: 12 }`.
  - `session: { expiresIn: 7 days, updateAge: 1 day, cookieCache: { enabled: false } }` (defaults,
    stated explicitly).
  - Model names mapped to prefixed tables (D1): `user.modelName: "auth_users"`, `session` →
    `auth_sessions`, `account` → `auth_accounts`, `verification` → `auth_verifications`, and through the
    organization plugin's `schema` option `organization` → `auth_organizations`, `member` →
    `auth_members`, `invitation` → `auth_invitations`.
  - Plugins: `admin({ ac, roles, defaultRole: "advertiser", adminRoles: ["admin"] })` and
    `organization({ allowUserToCreateOrganization: false, creatorRole: "owner" })` (teams off).
  - `rateLimit: { enabled: true, storage: "memory", window: 60, max: 100, customRules:
    { "/sign-in/email": { window: 60, max: 5 } } }` (console only; the checker never serves endpoints).
  - `advanced.ipAddress.ipAddressHeaders: ["x-sirius-client-ip"]`, a header the console sets from
    `server.requestIP(req)` after deleting any client-supplied copy (FR-020).
  - `telemetry: { enabled: false }`; `trustedOrigins: [origin of baseURL]`.
- **Rationale:** cookie names, table names and the role field must be identical on both sides or
  services see no session. One function makes that true by construction.
- **Verify:** `allowUserToCreateOrganization: false` still lets the console's server-side bootstrap
  call create organizations (R9); `disableSignUp` does not block admin-plugin `createUser`.

## R3. Read-only session check

- **Facts (Better Auth 1.7 source, `api/routes/session.ts`):** `getSession` writes in two cases:
  `updateSession` when the session is older than `updateAge` (skipped when
  `session.disableSessionRefresh` or `query.disableRefresh` is set), and `deleteSession` when it finds
  an expired session, unless `session.deferSessionRefresh` is set and the call is not a POST. Cookie
  cache writes are cookies only, and cookie cache is off here.
- **Decision:** the checker's options add `session.disableSessionRefresh: true` and
  `session.deferSessionRefresh: true`; it calls `auth.api.getSession({ headers, query:
  { disableRefresh: true } })` (returns data, never a `Response`, so no
  `Set-Cookie` can leak). Its database handle uses the read-only credentials (R6), so any write that a
  future version adds fails loudly instead of happening.
- **Verify (integration, T-tasks):** with the read-only login, checks of a fresh session, one older
  than `updateAge`, an expired one and a revoked one all succeed or answer "none" and leave the auth
  tables unchanged (row snapshot before and after); a direct `UPDATE auth_sessions` with the same
  credentials fails with permission denied. If the server-side call is treated as a POST and attempts
  the delete, the fallback is to stop calling `getSession` and resolve through `auth.$context`'s
  `internalAdapter.findSession(token)` after `verifySignedCookie` — the test decides.
- **Alternatives:** (a) trust `disableSessionRefresh` alone: leaves the expired-session delete; (b) a
  hand-written cookie verifier and SQL read (D2 option C): duplicates Better Auth's signed-cookie format.

## R4. Resolving a principal

- **Decision:** one check = `getSession` (session row by token, then the user row) plus one query of
  `auth_members` by `user_id` through the same adapter (`(await auth.$context).adapter.findMany({ model:
  "member", where: [{ field: "userId", value }] })`). Three indexed reads; no joins option (needs
  Drizzle relations R0.3 does not define). The role comes from `user.role`; an unknown or missing role
  maps to `role: null` in the internal result and to 403 on every role guard.
- **Index:** `auth_members(user_id)` and `auth_sessions(token)` (unique) are needed; the CLI output is
  checked for both, and the migration adds `auth_members_user_id_idx` if missing.
- **Banned users:** `user.banned === true` resolves to "none" (401) even if a session row survived.

## R5. Schema generation and drift

- **Decision:** `packages/auth/better-auth.schema.ts` (outside `src`, dev-only) builds the shared
  options with a lazy `createDatabase({ url: "postgres://schema-only@localhost/none" })` handle (opens
  nothing, R0.3 FR-003) and exports `auth`. `bun run --cwd packages/auth schema` runs
  `bunx auth@1.7.30 generate --config better-auth.schema.ts --output ../db/src/schema/auth.ts --yes`;
  then `bun run db:generate --name auth_tables`. Column names follow the CLI output (it emits
  snake_case column names for Drizzle; **verify**, and if it emits camelCase, add `fields` mappings in
  the shared options and regenerate so columns are snake_case like R0.3's `outbox`).
- **Drift check:** `packages/auth/src/schema.test.ts` compares `getAuthTables(authOptions(...))`
  (models, fields, required flags, unique flags) with the Drizzle tables exported from
  `@open-sirius/db` (`getTableConfig`). A plugin or option change without regeneration fails `bun test`.
- **Alternatives:** hand-written schema (drifts silently); `auth migrate` (writes the database
  directly, bypassing R0.3's migrations).

## R6. Read-only credentials

- **Decision:**
  - Custom migration `bun run db:generate --custom --name auth_readonly_role` (R0.3 note), SQL:
    create role `sirius_auth_reader` NOLOGIN if it does not exist (a `DO` block; roles are
    cluster-wide, so test databases share it), `GRANT USAGE ON SCHEMA public`, `GRANT SELECT ON
    auth_users, auth_sessions, auth_organizations, auth_members`, and nothing else. No password in any
    migration.
  - Dev command `bun run db:auth-reader` (`packages/db/src/cli/auth-reader.ts`): connects with
    `DATABASE_URL`, reads the user and password from `AUTH_DATABASE_URL`, creates or alters that login
    role (`LOGIN PASSWORD … IN ROLE sirius_auth_reader`), refuses when `NODE_ENV=production`. It is
    setup tooling like `db:migrate`, not state.
  - Test helper in `@open-sirius/db/testing`: `createAuthReader(testDatabase)` creates a uniquely
    named login role in the reader role, returns `{ url, drop() }`.
  - Services read `AUTH_DATABASE_URL`; the console reads `DATABASE_URL`.
- **Rationale:** the ADR's "read-only credentials" becomes a database guarantee, not a convention, and
  password hashes (`auth_accounts`) are unreadable by the services.
- **Alternatives:** `SET ROLE` after connecting as the owner (the owner's password is still on the
  service); a separate Postgres schema with `GRANT SELECT ON ALL TABLES` (D1 option C).

## R7. Console proxy

- **Decision:** a Hono route in `apps/console/src/proxy.ts`: `app.all("/api/:service/*")` for
  `service ∈ PROXIED_SERVICES` (from `packages/api`), target `serviceUrl(service)` from
  `packages/config`. Request: path rest and query unchanged; headers allowlist `cookie`,
  `content-type`, `accept`, `accept-language`, plus `traceparent`/`tracestate` injected by R0.7's traced
  `fetch` and `x-deadline-ms` = 10 000 (or the smaller incoming value); body streamed (`duplex: "half"`).
  Response: status and body streamed; headers allowlist `content-type`, `content-length`,
  `cache-control`, `retry-after`, `location`; `set-cookie` and hop-by-hop headers dropped. Unsafe
  methods with an `Origin` other than the console's → 403 `{ error: "forbidden" }`. Connection refused
  → 502 `{ error: "service_unavailable", service }`; timeout (`withTimeout` from `packages/deadline`) →
  504 `{ error: "service_timeout", service }`; both logged at `warn` with the service name.
- **No circuit breaker:** console calls are not hot-path per-request calls (constitution Definitions,
  Principle VI applies to those); the timeout bounds every call.
- **No session check in the proxy:** services are the authority; a second check doubles Postgres reads.
- **Alternatives:** direct browser calls with CORS (cookies cross origins, credentials mode, three CORS
  configs); a generic `/api/*` catch-all (would swallow `/api/auth` and console routes).

## R8. Console sign-in wiring

- **Server:** `createConsoleApp({ auth, log, fetch? })` in `src/app.ts`: `app.on(["GET","POST"],
  "/api/auth/*", (c) => auth.handler(c.req.raw))`; a session middleware (the issuer's own `getSession`,
  refresh allowed: the console is the writer) on `/api/services`; the proxy. `src/index.ts` creates the
  database from `DATABASE_URL`, the issuer, overwrites `x-sirius-client-ip` from `server.requestIP`,
  and passes `/api/*` to the app as today. Better Auth errors from a database outage → 503
  `{ error: "auth_unavailable" }` (an `onError` around the handler using R0.3's `isDbUnavailable`).
- **Browser:** `src/auth-client.ts` with `createAuthClient({ basePath: "/api/auth", plugins:
  [adminClient(), organizationClient()] })` (same origin, no base URL). Route tree: a root route; a
  public `/sign-in` route; a pathless `_app` layout route with `beforeLoad` that calls
  `authClient.getSession()` and throws `redirect({ to: "/sign-in", search: { redirect } })` when there
  is none; the existing pages move under it. The nav shows email, role, account names
  (`authClient.organization.list()`) and a sign-out button.
- **Return target:** `safeRedirect(target)` (pure, unit-tested) accepts only paths starting with a
  single `/`, not `//` or `/\`, without a scheme; anything else becomes `/`.
- **UI:** `packages/ui` gains the shadcn `alert` primitive and a `SignInForm` composition (props:
  `onSubmit(email, password)`, `pending`, `error`), browser-safe, no fetch.

## R9. Bootstrap command

- **Decision:** `apps/console/src/cli/auth-admin.ts`, run as `bun run --cwd apps/console auth:admin
  <command>`, using the issuer created from `DATABASE_URL` (so the console app stays the only writer).
  Commands: `create-user --email --name --role [--password-stdin]`, `set-role --email --role`,
  `set-password --email --password-stdin`, `create-account --name --slug`, `add-member --email
  --account <slug>`, `remove-member --email --account <slug>`, `list`. Server-side calls: admin plugin
  `createUser` (no headers: no permission check), and for the rest the issuer's adapter /
  `internalAdapter` (`updateUser`, `updatePassword` with `ctx.password.hash`, organization and member
  create/delete) where the HTTP-facing API needs a session. Roles validated against `ROLES` before any
  write; every command is one transaction where it writes more than one row. Output: IDs and emails
  only.
- **Verify:** which server API calls work without a session in 1.7.30 (createOrganization with
  `userId`, addMember); tests pin the chosen calls.

## R10. Spans and p99 proof (from R0.7)

- **Spans:**
  - SERVER spans per request from `createService()` (R0.7), unchanged: `GET /campaigns` etc., and
    `ALL /api/auth/*`, `ALL /api/:service/*` on the console.
  - INTERNAL `auth.session.check` around each service-side check (`withSpan()` from `packages/obs`),
    attributes `auth.outcome` (`ok` | `none` | `unavailable`) and `auth.role` (when ok). No user ID,
    email, account IDs, cookie or token. Unavailable records the exception and sets ERROR.
  - CLIENT span per proxied call from R0.7's traced `fetch`, attribute `sirius.target_service`,
    carrying `traceparent` and `x-deadline-ms`, so the service's SERVER span is its child.
- **p99 proof:** (1) integration test `session-check.integration.test.ts` runs 200 sequential checks
  against Postgres with the read-only login and asserts p99 < 50 ms (CI-tolerant bound for the 20 ms
  target, SC-005); (2) locally, with `obs` up, a burst of 500 signed-in `GET /campaigns` through the
  console, then `bun run signoz p99 campaign-api` and the `auth.session.check` row must be < 20 ms;
  quickstart step records how.
- **Redaction:** `cookie` and `authorization` headers are never captured (R0.7 leaves header capture
  off); the check's errors are logged with error name and redacted database address only.

## R11. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow | Down | Effect |
|---|---|---|---|
| Postgres, for a service's session check | Check abandoned after 2 s (`withTimeout`) → 503 `auth_unavailable`, `retry-after: 5` | Same within connect limit (R0.3: 5 s connect, but the 2 s check timeout answers first) → 503 | Control-plane calls fail closed; the hot path is untouched. Extends the "Postgres" failure-policy row (task) |
| Postgres, for console sign-in and console session | Better Auth call bounded by R0.3's connect timeout; console answers 503 | 503 `auth_unavailable`; sign-in page shows "Sign-in is unavailable, try again" | Nobody can sign in; already signed-in users get 503 from services too |
| A proxied service | 504 after 10 s | 502 within the connect failure (< 1 s locally) | The page shows the service error; other services keep working |
| npm registry at install | Install fails, lockfile pins versions | Same | No runtime effect |

No new circuit breaker: none of these is called per request on the hot path.

## R12. Latency budget (Principle I)

No hot-path code changes: `ad-server`, `rtb-gateway` and `tracker` never import `packages/auth` or
`better-auth` (unit check). No change to the direct-sold, RTB, beacon or SSAI budgets. Control-plane
per-request cost added: session check p99 ≤ 20 ms (three indexed reads on local Compose), proxy
overhead p99 ≤ 5 ms on top of the service. "Campaign change → live < 30 s" gains at most one check.

## R13. Enforcement checks

- `packages/auth/src/boundaries.test.ts`: no non-test file under `apps/*/src` or `packages/*/src`
  (excluding `packages/auth/src/testing/`) imports `@open-sirius/auth/testing`;
  `apps/{ad-server,rtb-gateway,tracker}/package.json` declare neither `@open-sirius/auth` nor
  `better-auth`; only `apps/console` imports `createAuthIssuer` (grep of non-test sources); no source
  file contains `Bearer dev`.
- `packages/auth/src/schema.test.ts`: drift (R5).
- `session-check.integration.test.ts`: no writes (R3), permission denied on a write.
- Contract test `sessionCheckerContract` (D2) run against the in-memory double, the memory-adapter
  checker (unit) and the Postgres checker (integration).

## R14. Settings

| Variable | Read by | Local default (`.env.example`) |
|---|---|---|
| `BETTER_AUTH_SECRET` | console, campaign-api, reporting-api, onboarding | `dev-only-change-me-32-characters-min` |
| `BETTER_AUTH_URL` | same four | `http://localhost:3000` |
| `DATABASE_URL` | console (issuer), `db:auth-reader` | as R0.3 |
| `AUTH_DATABASE_URL` | the three services; `db:auth-reader` (to create the login) | `postgres://sirius_auth_ro:sirius-auth-ro-dev@localhost:5432/sirius` |

Each app reads them in `src/index.ts` with `env()` from `packages/config`; `src/app.ts` takes built
objects, so `bun test` needs none of them.

## Design It Twice

Each pass started from the requirement, not from the previous design.

### D1. Auth tables (home `packages/db`)

Requirement: Better Auth's seven models in R0.3's migrations; services can read exactly what a check
needs and nothing else; names do not collide with R1.1's tables (`advertisers`, `campaigns`, …).

| Design | Surface | Hidden | Grants | Tradeoffs |
|---|---|---|---|---|
| A. Better Auth default names (`user`, `session`, `member`, …) in `public` | Zero config | Nothing | Per table | `user` is a reserved word; `session`, `member`, `account` are generic and confusing next to R1.1's billing "account" |
| **B. Prefixed names (`auth_users`, …) in `public` through `modelName`** | Seven `modelName` options in the shared config | Table names, from both sides | Per table, four `SELECT`s | CLI regenerates the same names; one extra option per model |
| C. A Postgres schema `auth` (`schemaName`) | One option, plus `schemaFilter` change in R0.3's `drizzle.config.ts` | Schema qualification | `GRANT SELECT ON ALL TABLES IN SCHEMA auth` (too broad: includes password hashes) | Touches R0.3's config and its drift checks; broad grant would need per-table grants anyway |

**Chosen: B.** Clear names, least-privilege grants, no change to R0.3's tooling. C loses on the grant
(it would expose `auth_accounts`) and on touching R0.3's configuration; A on naming.

### D2. Session-check interface (home `packages/auth`)

Requirement: services get a principal or a 401/403/503 per request; they can never issue or write a
session; tests run without a database; the hot path never sees it. Hide: Better Auth, cookies,
refresh settings, membership lookup.

| Design | Surface | Hidden | Errors | Testability | Tradeoffs |
|---|---|---|---|---|---|
| A. One `createAuth({ db })` returning the Better Auth instance; services call `auth.api.getSession` | One factory, Better Auth's whole API | Little | Each service maps errors itself | Needs Better Auth in every test | Services hold write endpoints; refresh settings per caller; breaks "one writer" by convention only |
| **B. Two factories over shared options: `createAuthIssuer` (console) and `createSessionChecker` → `SessionChecker { check(headers) }`; Hono `requireSession(checker)`, `requireRole(...)`, pure `canAccessAccount`** | Two factories, one port with one method, two middlewares, one pure function | Better Auth, cookie names, refresh, membership query, timeout | Result union `ok | none | unavailable`, mapped once to 401/503; 403 from the guard | Port has an in-memory double; shared contract test runs against three implementations | Two factories to keep aligned (by the shared options function) |
| C. No Better Auth on services: verify the signed cookie and `SELECT` the session row directly | A checker with a SQL query | Everything | Same as B | Easy | Re-implements Better Auth's cookie signing and session semantics; silently breaks on upgrade |

**Chosen: B.** The port is small and deep, the two implementations (Better Auth and in-memory) make it
a real seam, and the checker cannot write by construction (options plus read-only role). A leaks write
capability to services; C copies a library's private format.

### D3. Roles and tenants (home `packages/auth`)

Requirement: three platform roles, two of them cross-account; advertisers limited to member accounts;
role changes effective at once.

| Design | Where the role lives | Cross-account | Tradeoffs |
|---|---|---|---|
| **A. Admin plugin `user.role` with custom access control (admin without impersonation), membership via organization plugin** | `auth_users.role` | Role check, no membership needed | Admin plugin adds ban fields and admin endpoints (console only); `createUser` works server-side without sign-up |
| B. `user.additionalFields.role` (input: false), organization plugin for membership | `auth_users.role` | Same | No admin endpoints; user creation and role changes need hand-written adapter calls and validation |
| C. Only organization roles (`ad-ops` as an org role in every account) | `auth_members.role` | Operators must be members of every account; new accounts need back-filled memberships | Wrong model for cross-account roles; ADR says `admin`/`ad-ops` act across accounts |

**Chosen: A.** It gives validated role writes, bans and server-side user creation for the bootstrap
command; impersonation is removed from the `admin` role's statements and `ad-ops`/`advertiser` get no
admin statements. B would reimplement what A ships; C contradicts the ADR.

### D4. Console proxy paths (home `packages/api`, control-plane HTTP APIs)

Requirement: R1.2's typed clients need one stable base URL per service in the browser; `/api/auth/*`
and console routes must not collide.

| Design | Surface | Tradeoffs |
|---|---|---|
| **A. `/api/<service-name>/*` with `PROXIED_SERVICES` and `consoleApiBase(service)` in `packages/api`** | One constant, one function | Service names appear in browser URLs; clients use `campaignClient(consoleApiBase("campaign-api"))` |
| B. Per-resource paths (`/api/campaigns`, `/api/reports`) with a routing table in the console | A table per route | Every new route touches the console; collisions with console routes |
| C. No proxy; clients call service URLs with CORS | Base URLs from config in the browser | Cross-origin cookies, CORS on three services, ADR default rejected |

**Chosen: A.** Smallest stable surface; the console never learns individual routes.
