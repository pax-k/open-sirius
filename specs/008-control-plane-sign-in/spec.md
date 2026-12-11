# Feature Specification: Control-plane sign-in

**Feature Branch**: `008-control-plane-sign-in`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.8: Control-plane sign-in. Real users and tenants on every control-plane write. In: Better Auth in `packages/auth` (Drizzle adapter, factory taking its database), the handler at `/api/auth/*` in `console`, auth tables in the R0.3 migrations, email and password sign-in, organizations as advertiser accounts, roles `admin`, `ad-ops` and `advertiser`, a console sign-in page (shadcn/ui), a read-only session check (`disableSessionRefresh`, read-only credentials) as Hono middleware that `campaign-api`, `reporting-api` and `onboarding` use instead of the dev token, the console proxy to those services forwarding the cookie, an in-memory test double in the `testing` export. Deferred: SSO/OIDC and service-to-service auth (R11.7). Per [ADR 0011](docs/adr/0011-better-auth-for-control-plane.md)"

## Context

Today every control-plane write accepts a hard-coded `Authorization: Bearer dev` token
(`MOCK(R0.8)` in `packages/auth` and `apps/campaign-api`), reads are open, and `reporting-api` and
`onboarding` check nothing. Campaign management (R1.1, R1.2) is the first real write surface, so real
people, roles and tenants (advertiser accounts) must exist first
([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).

The design is fixed by ADR 0011 and its Later notes: the console hosts sign-in on its own origin and
is the only writer of the auth data; `campaign-api`, `reporting-api` and `onboarding` only check
sessions, with session refresh off and read-only database credentials; the console forwards calls
to those services under `/api/<service>` together with the session cookie. Auth data lives in
Postgres through the R0.3 foundation ([specs/003-postgres-foundation](../003-postgres-foundation/)).
The hot path (`ad-server`, `rtb-gateway`, `tracker`) takes no part.

People served: operators (`admin`, `ad-ops`) and advertiser users who sign in to the console; the
contributors who build R1.1, R1.2, R1.9 and R5.x on a real principal; and the operator who bootstraps
the first accounts.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in to the console (Priority: P1)

An operator opens the console, is sent to a sign-in page, enters an email and password, and lands on
the page they first asked for. The console shows who they are, their role and the advertiser accounts
they belong to, and lets them sign out. Wrong credentials give one generic message; nobody can tell
whether the email exists.

**Why this priority**: every other story needs a signed-in person; without it there is no principal
to check.

**Independent Test**: with the `core` profile up and one bootstrapped user, open the console in a
browser, get redirected to the sign-in page, sign in, see the requested page and the user's identity,
sign out, and get redirected to sign-in again.

**Acceptance Scenarios**:

1. **Given** a visitor without a session, **When** they open any console page, **Then** they see the
   sign-in page, and after a successful sign-in they land on the page they opened.
2. **Given** a known user, **When** they submit a wrong password or an unknown email, **Then** they
   see the same generic error and stay signed out.
3. **Given** a signed-in user, **When** they sign out, **Then** their session ends, the next console
   page sends them to sign-in, and a service called with the old cookie answers "not signed in".
4. **Given** a sign-in link whose return target points to another site, **When** sign-in succeeds,
   **Then** the user lands on the console home page instead.
5. **Given** repeated failed sign-ins from one client, **When** the limit is exceeded, **Then** further
   attempts are refused for a short window with a "too many attempts" message.

---

### User Story 2 - Control-plane services enforce who may do what (Priority: P1)

`campaign-api`, `reporting-api` and `onboarding` accept a request only when it carries a valid
session, and only for the roles allowed on that route. They identify the person, their role and their
advertiser accounts on every request, and they never extend, create or delete a session. The dev token
no longer works anywhere.

**Why this priority**: this is the entry's intent, "real users and tenants on every control-plane
write"; R1.1 and R1.2 depend on it.

**Independent Test**: call each service with no cookie (refused, not signed in), with an advertiser's
cookie on an operator-only route (refused, forbidden), with an operator's cookie (accepted), and with
`Authorization: Bearer dev` (refused); confirm the auth data in Postgres is byte-for-byte unchanged by
all of these checks.

**Acceptance Scenarios**:

1. **Given** no session, **When** any non-probe route of the three services is called, **Then** it
   answers "not signed in" (401) and runs no handler.
2. **Given** a valid session of a role the route does not allow, **When** the route is called,
   **Then** it answers "forbidden" (403) and runs no handler.
3. **Given** a valid `admin` or `ad-ops` session, **When** `POST /campaigns`, `GET /campaigns`,
   `GET /reports/delivery` or `POST /sources/propose` is called, **Then** the request is handled as
   today.
4. **Given** a session that is close to its refresh age, expired, or revoked, **When** a service
   checks it, **Then** the service writes nothing to the auth data (no extension, no deletion), and an
   expired or revoked session is answered as "not signed in".
5. **Given** a request with `Authorization: Bearer dev` and no session, **When** any service is
   called, **Then** it answers 401.
6. **Given** a user whose role changes or who is removed from an account, **When** their next request
   arrives, **Then** the service applies the new role or membership (no stale cache).
7. **Given** the liveness and readiness probes, **When** they are called without a session, **Then**
   they answer as today.

---

### User Story 3 - The console reaches the services on the user's behalf (Priority: P1)

The console forwards `/api/campaign-api/*`, `/api/reporting-api/*` and `/api/onboarding/*` to the
matching service with the user's session cookie, so the browser talks only to the console's origin.
When a service is down or slow, the console answers with a clear "service unavailable" or "service
timed out" error naming the service, instead of hanging.

**Why this priority**: ADR 0011's "forwarded cookie" only works through this proxy, and R1.2's pages
call the services through it.

**Independent Test**: signed in, call `GET /api/campaign-api/campaigns` on the console and get the
service's answer; stop `campaign-api` and get a 502 naming it; make it hang and get a 504 within the
proxy timeout.

**Acceptance Scenarios**:

1. **Given** a signed-in browser, **When** it calls `/api/<service>/<path>` on the console, **Then**
   the service receives `<path>` with the same method, query, body and session cookie, and the browser
   receives the service's status and body.
2. **Given** a service that sets cookies or sends other response headers outside the allowed list,
   **When** the console relays the answer, **Then** those headers are dropped.
3. **Given** a state-changing request whose `Origin` is not the console's own, **When** it reaches the
   proxy, **Then** it is refused (403) and not forwarded.
4. **Given** a service that refuses connections, **When** it is called through the proxy, **Then**
   the console answers 502 with the service name within 1 s.
5. **Given** a service that does not answer, **When** it is called through the proxy, **Then** the
   console answers 504 with the service name after the proxy timeout.
6. **Given** a path under `/api/` that is not a proxied service, `/api/auth/*` or a console route,
   **When** it is called, **Then** the console answers 404 and forwards nothing.

---

### User Story 4 - Advertiser accounts and roles exist and can be bootstrapped (Priority: P2)

An operator creates the first `admin` on an empty database, creates advertiser accounts, creates users
with a role, adds users to accounts and resets a password, all from a console-owned command, without
any public sign-up. `admin` and `ad-ops` act across every account; an `advertiser` belongs only to the
accounts they were added to.

**Why this priority**: sign-in needs users, and tenant checks need accounts and memberships; but a
user-management screen is not needed yet.

**Independent Test**: on a fresh migrated database run the bootstrap command to create an admin, an
account and an advertiser in that account; sign in as each; confirm the advertiser's identity lists
exactly that account and the admin's role allows cross-account access.

**Acceptance Scenarios**:

1. **Given** a fresh database, **When** the operator creates a user with role `admin` through the
   bootstrap command, **Then** that user can sign in and is reported with role `admin`.
2. **Given** an account and an `advertiser` user added to it, **When** that user signs in, **Then**
   their identity lists that account and no other.
3. **Given** a public visitor, **When** they try to register through the sign-in endpoints, **Then**
   registration is refused.
4. **Given** the bootstrap command, **When** a password is supplied, **Then** it is read from standard
   input and never echoed, logged or stored in plain text.
5. **Given** an attempt to give a user a role other than `admin`, `ad-ops` or `advertiser`, **When**
   the command runs, **Then** it fails without changing anything.

---

### User Story 5 - Contributors test auth without a database (Priority: P2)

A contributor writing a service test gets an in-memory session double and a full in-memory sign-in
setup from the auth package's test-only export, so `bun test` covers 401, 403 and the allowed path
with no infrastructure, and production code can never import the doubles.

**Why this priority**: constitution VII and docs/testing.md require doubles in a `testing` export;
every later control-plane entry writes tests against them.

**Independent Test**: run `bun test` with Postgres stopped: the auth package, the three services and
the console all pass their auth cases; a production file importing the test export fails the boundary
check.

**Acceptance Scenarios**:

1. **Given** the in-memory double seeded with a principal, **When** a service test sends its cookie,
   **Then** the service sees that principal.
2. **Given** the same behavioral checks, **When** they run against the in-memory double, the in-memory
   Better Auth setup and (in the integration run) Postgres, **Then** all three pass.
3. **Given** a non-test file that imports the auth test export, **When** `bun test` runs, **Then** a
   boundary check fails naming the file.

### Edge Cases

- **Postgres slow or down for a service's session check:** the check gives up after its time limit
  (2 s) and the service answers 503 "auth unavailable" with a retry hint. It never treats an
  unreachable database as "not signed in" and never lets the request through (fails closed). Probes
  keep answering as today; readiness wiring is R0.5's.
- **Postgres down for the console:** sign-in, sign-out and the session check behind console pages
  answer 503 "sign-in unavailable"; the sign-in page shows a "try again later" message. The hot path is
  unaffected (it never calls auth).
- **Service down or slow behind the proxy:** 502 or 504 naming the service (User Story 3).
- **A write attempted with the read-only credentials** (for example a library upgrade that starts
  refreshing sessions on the service side): the database refuses it, the service answers 503 and logs
  an error; the integration test that exercises refresh-age, expired and revoked sessions fails first.
- **Session cookie present but malformed or forged:** "not signed in" (401), never 500.
- **User with a role value outside the three roles** (for example written by hand): treated as
  forbidden (403) on every role-checked route.
- **Advertiser with no account:** can sign in and sees an empty account list; every operator-only
  route answers 403.
- **Banned or deleted user:** sessions are revoked by the action; a later check answers 401.
- **Signing secret missing, too short, or different between console and services:** the process fails
  at start with a message naming the setting (never its value); a mismatch shows up as 401 in the
  integration test, not as silent acceptance.
- **Console base URL mismatch** between console and services (which changes the cookie name and
  security flags): services see no session; the startup configuration uses the same setting for both.
- **Return target after sign-in** that is absolute, protocol-relative or otherwise off-site: ignored.
- **Request body sizes through the proxy:** streamed through unchanged (onboarding CSV samples).
- **Clock skew between console and services:** expiry is decided from the stored expiry time and the
  checking process's clock; skew below one minute has no visible effect (sessions last days).

## Requirements *(mandatory)*

### Functional Requirements

**Auth package and data**

- **FR-001**: `packages/auth` MUST provide the Better Auth configuration as factories that take their
  database handle and settings; importing the package MUST do no I/O and read no environment.
- **FR-002**: There MUST be two factories: an issuing one used only by the console (sign-in,
  sign-out, session refresh, account administration) and a checking one used by the services, built
  from the same shared options so cookie names, tables and roles always agree.
- **FR-003**: The checking factory MUST never write auth data: session refresh disabled, refresh
  deferred so expired sessions are not deleted on check, no cookie cache, and it MUST be given
  read-only database credentials in every environment.
- **FR-004**: Auth tables (users, sessions, accounts, verifications, organizations, members,
  invitations) MUST be defined in `packages/db` and created by the R0.3 migrations; a hand-written
  migration MUST create a read-only database role with read access to exactly the tables a session
  check needs (users, sessions, organizations, members), and nothing on accounts (password hashes),
  verifications or invitations.
- **FR-005**: A unit check MUST fail when the auth table definitions in `packages/db` drift from the
  tables the shared Better Auth options expect.
- **FR-006**: Email and password MUST be the only sign-in method; public sign-up MUST be disabled;
  email verification and password-reset emails are out of scope.
- **FR-007**: Each user MUST have exactly one platform role among `admin`, `ad-ops` and `advertiser`;
  new users default to `advertiser`.
- **FR-008**: An organization MUST represent one advertiser account (tenant); membership links users
  to accounts.

**Session check**

- **FR-009**: The auth package MUST provide Hono middleware that resolves the session from the
  request's cookie and exposes a principal (user ID, role, the IDs of the accounts the user is a
  member of) to handlers; 401 when there is no valid session, 503 when the check cannot complete
  within 2 s.
- **FR-010**: It MUST provide a role guard (403 when the principal's role is not in the allowed set)
  and a pure account check (`admin` and `ad-ops` may act on any account; `advertiser` only on accounts
  it is a member of) for later entries to use on tenant-scoped routes.
- **FR-011**: Error bodies MUST be `{ "error": "unauthorized" }` (401), `{ "error": "forbidden" }`
  (403) and `{ "error": "auth_unavailable" }` (503, with `retry-after`), and MUST NOT reveal whether a
  user, session or account exists.
- **FR-012**: `campaign-api`, `reporting-api` and `onboarding` MUST apply the session middleware to
  every route except `/healthz` and `/readyz`, and MUST allow only `admin` and `ad-ops` on their
  current routes (see Assumptions for why advertisers wait for R1.1 and R1.9).
- **FR-013**: The dev token MUST be removed: the `Bearer dev` principal, its hint text and every
  `MOCK(R0.8)` marker.
- **FR-014**: Role and membership changes MUST take effect on the next request (no session-data
  cache on either side).

**Console**

- **FR-015**: The console MUST serve the Better Auth handler at `/api/auth/*` on its own origin, and
  be the only process that writes auth data.
- **FR-016**: The console MUST show a sign-in page built from `packages/ui` components, redirect
  every other page to it when there is no session, return to the requested in-console page after
  sign-in (rejecting off-site targets), show the user's email, role and accounts, and offer sign-out.
- **FR-017**: The console's own `/api/*` routes (today `/api/services`) MUST require a session.
- **FR-018**: The console MUST forward `/api/campaign-api/*`, `/api/reporting-api/*` and
  `/api/onboarding/*` to the matching service, passing method, path rest, query, body, the session
  cookie, `content-type`, `accept`, the trace context and a deadline header; it MUST drop every other
  request header and drop `set-cookie` and hop-by-hop headers from responses.
- **FR-019**: The proxy MUST refuse a state-changing request whose `Origin` header is present and not
  the console's origin (403), answer 502 when the service is unreachable and 504 after a 10 s timeout,
  both naming the service.
- **FR-020**: Sign-in attempts MUST be rate limited per client address, with the address taken from
  the connection, not from client-supplied headers.
- **FR-021**: The console MUST provide a bootstrap command to create a user (with role), create an
  account, add or remove a member, set a user's role and set a password; passwords come from standard
  input; no secret appears in output or logs.

**Testing, observability and boundaries**

- **FR-022**: The auth package's `testing` export MUST provide an in-memory session double and an
  in-memory Better Auth setup, plus a shared behavioral check that the double, the in-memory setup and
  the Postgres setup all pass; production code MUST NOT import it (unit check).
- **FR-023**: `ad-server`, `rtb-gateway` and `tracker` MUST NOT depend on the auth package or Better
  Auth (unit check).
- **FR-024**: Each session check MUST be timed as one span with its outcome and role, carrying no
  email, user ID, cookie or token; each proxied call MUST be a client span naming the target service.
- **FR-025**: No password, session token, cookie value or signing secret MAY appear in logs, spans,
  error bodies or test output.

### Key Entities

- **User**: a person who signs in; email (unique), name, platform role, banned flag.
- **Session**: a signed-in browser; opaque token in an HTTP-only cookie, expiry, client address and
  agent, user; written only by the console.
- **Credential (account)**: a user's email-and-password credential (password hash); never readable by
  the services.
- **Advertiser account (organization)**: the tenant; name, unique slug.
- **Membership (member)**: a user in an advertiser account.
- **Principal**: what a service sees per request: user ID, platform role, member account IDs.
- **Read-only auth role**: the database role whose credentials the services use.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A bootstrapped user goes from opening the console to seeing the requested page in under
  30 seconds, with one form submission.
- **SC-002**: 100% of non-probe routes on the three services refuse requests without a valid session,
  and 100% of operator-only routes refuse advertisers (checked by automated tests per route).
- **SC-003**: Across the integration run, service-side checks of fresh, refresh-age, expired and
  revoked sessions cause zero changes to the auth data, and an attempted write with the services'
  credentials is refused by the database.
- **SC-004**: A signed-out or revoked session is refused by every service on the very next request.
- **SC-005**: A service-side session check adds at most 20 ms at p99 on local Compose (and the test
  bound is 50 ms at p99 over 200 checks, to tolerate CI machines).
- **SC-006**: With a service stopped, the console answers its proxied calls with an error naming the
  service within 1 s; with the service hung, within 11 s.
- **SC-007**: With Postgres stopped, every service answers protected routes with 503 within 3 s, and
  never with 200 or 401.
- **SC-008**: `bun test` passes with no infrastructure running, including all auth cases of the three
  services and the console.
- **SC-009**: A search for `MOCK(R0.8` and for `Bearer dev` in apps, packages and docs returns nothing.

## Assumptions

- **Technology named by the entry and ADR 0011:** Better Auth (latest stable, 1.7.x on 2026-12-11) with
  its Drizzle adapter on the R0.3 `createDatabase()` handle, its organization plugin for accounts and
  its admin plugin for the platform role; Hono middleware; shadcn/ui primitives from `packages/ui`.
- **Advertisers on today's routes.** The current campaign, report and onboarding routes have no
  account scoping (campaign rows carry an advertiser ID that R1.1 defines; delivery rows carry none
  until R1.9). Letting advertisers call them would leak other tenants' data, so R0.8 allows only
  `admin` and `ad-ops` there and ships the account check for R1.1, R1.9 and R5.x to apply when their
  data is scoped. Advertisers can sign in and see their accounts.
- **Account ID is the organization ID.** The advertiser account (tenant) ID used by later entries is
  the organization's ID; R1.1 references it from its advertiser rows.
- **Organization roles are unused.** Better Auth's built-in per-organization roles (owner, admin,
  member) are not part of authorization; membership is. Members are added with the built-in `member`
  role.
- **No public sign-up, no emails.** There is no email service in Compose; users are created and
  passwords reset through the console's bootstrap command. Email verification is off.
- **Session lifetime:** Better Auth defaults (7 days, extended by the console at most once a day of
  use). No session cookie cache, so revocation and role changes apply at once.
- **Services see the cookie directly** when called on their own ports in local development; the
  console proxy is the path browsers use. Both work because the services check the cookie themselves.
- **The proxy does not check the session itself;** the services are the authority. This avoids a
  second Postgres read per call.
- **Proxy timeout 10 s**, passed down as `x-deadline-ms`; no circuit breaker, because the console's
  calls are not hot-path "per request" calls (constitution Definitions) and a breaker would hide a
  recovered service for no gain at console traffic levels.
- **Observability helpers come from R0.7** (`withSpan()`, traced `fetch` in `packages/obs`). R0.8 is
  planned to be implemented after R0.7 (see Open decisions).
- **Service-to-service calls** (none exist yet; `media-worker` → `campaign-api` arrives in R4.1) are
  R11.7; nothing here authenticates a service.
- **Readiness:** whether `/readyz` includes the auth database is R0.5's decision; R0.8 leaves probes
  unauthenticated.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| May advertisers call today's campaign, report and onboarding routes? | No: `admin` and `ad-ops` only until R1.1 (campaigns) and R1.9 (reports) scope data by account; onboarding stays operator-only | Advertiser access needs account filtering in the `packages/api` routers first; the role lists in the three services change |
| Self-service sign-up or invitations? | Neither: users are created by an operator with the console bootstrap command | Enable sign-up or the organization plugin's invitations; needs an email service (new Compose service and ADR) |
| A user and account management screen in the console? | Not in R0.8; the bootstrap command covers it | A new roadmap entry adds admin pages using Better Auth's admin and organization endpoints |
| Session lifetime and idle timeout | Better Auth defaults: 7 days, refreshed daily by the console | Shorter lifetimes change two options in the shared configuration; no schema change |
| How production gets the read-only credentials | A migration creates a no-login read-only role; a dev command creates the local login user from `AUTH_DATABASE_URL`; production operators create their own login user in that role | A secrets manager or IaC creates it; the command stays dev-only |
| Should R0.8 formally depend on R0.7 (spans)? | Yes, proposed for ROADMAP.md; the plan uses R0.7's span helpers | If R0.8 lands first, its span tasks move to a follow-up and the check is logged with a duration field only |
