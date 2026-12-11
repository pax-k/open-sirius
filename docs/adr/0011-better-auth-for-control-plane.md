# 0011. Better Auth for control-plane sign-in, hosted by the console

- **Status:** Accepted
- **Date:** 2026-12-11
- **Supersedes:** none
- **Roadmap:** R0.8 (and R1.1, R1.2, which depend on it)

## Context

[ADR 0007](0007-bun-hono-react-tanstack.md) picked Better Auth as the auth library but left sign-in
unscheduled, so `campaign-api` writes accept a hard-coded `Bearer dev` token
([packages/auth](../../packages/auth/src/index.ts)). Campaign management (R1.1, R1.2) is the first
real write surface, so sign-in has to exist before it. Three questions were open: which app runs the
auth handler and owns its tables, how users map to tenants (advertiser accounts, see the
[glossary](../domain/glossary.md)), and whether the hot path takes part.

## Decision

- **Library:** Better Auth with its Drizzle adapter on Postgres (Drizzle over `Bun.sql`, R0.3).
  Configuration lives in `packages/auth` as a factory that takes its database, so the package does no
  I/O on import and tests can pass an in-memory adapter.
- **Host and single writer:** `console` mounts the Better Auth handler at `/api/auth/*`, on the same
  origin as the UI, so session cookies need no CORS. It is the only writer of the auth tables (users,
  sessions, accounts, verifications, organizations, members).
- **Services check sessions, never issue them:** `campaign-api`, `reporting-api` and `onboarding`
  resolve the session from the forwarded cookie with the same `packages/auth` config and read-only
  access to the auth tables. They return 401 with no session and 403 when the role or tenant does not
  match.
- **Tenants:** a Better Auth organization is an advertiser account (the tenant). Roles: `admin` and
  `ad-ops` act across accounts; `advertiser` sees only its own organizations.
- **Sign-in methods:** email and password first. OIDC/SSO through Better Auth plugins comes later.
- **Hot path is out of scope:** `ad-server`, `rtb-gateway` and `tracker` never call auth. Ad requests
  are identified by zone, and beacons by their signed tracking token
  ([constitution I](../../.specify/memory/constitution.md)).
- **Service-to-service auth** stays on the [Later](../../ROADMAP.md#later) list.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep the dev token until a later milestone | R1.1 and R1.2 would ship campaign writes with no real principal or tenant check. |
| A separate `auth` app | One more service on the request path of every console call, for no gain: the console already serves the UI and forwards `/api/*`. |
| Each service runs its own Better Auth handler | Several writers to the same session tables, which breaks constitution III. |
| An external identity provider only (OIDC) | Needs an IdP in local Compose; Better Auth can add OIDC later through a plugin. |

## Consequences

- **Easier:** one session model for the console and every control-plane API; tenant checks come from
  organization membership instead of request parameters.
- **Harder:** services that check sessions read Postgres per control-plane request (allowed: they are
  not on the hot path), and the console becomes a dependency of sign-in.
- **Revisit** when service-to-service auth or SSO is scheduled, or if session checks need caching.

## Later notes

- 2026-12-11: Better Auth's `getSession` extends and writes a session older than `updateAge`. To
  keep `console` the only writer, the service-side instance from the `packages/auth` factory sets
  `session.disableSessionRefresh: true` and uses read-only database credentials; an R0.8 test fails
  if a service-side check writes.
- 2026-12-11: "Forwarded cookie" assumes the console proxies `/api/<service>`. That is now the
  default in [ARCHITECTURE.md](../../ARCHITECTURE.md#shared-packages-for-http), confirmed in R0.8's
  plan rather than R1.2's.
- 2026-12-11: SSO/OIDC and service-to-service auth moved from the Later list to
  [R11.7](../../ROADMAP.md#m11-yield-money-and-enterprise), a post-MVP entry.
