# Contract: `@open-sirius/auth` API

- **Home:** `packages/auth` (constitution V, "Anything else: the provider's package"; ADR 0011 puts the
  Better Auth config and the session middleware here). Tasks move this draft into
  `packages/auth/src/*.ts`; afterwards the code and its TSDoc are authoritative.
- **Replaces:** `Principal { id, tenantId, roles }`, `authenticate`, `unauthorized`, `withAuth` and the
  `Bearer dev` principal (`MOCK(R0.8)`). Only `apps/campaign-api` imports them today.
- Choices: [research.md](../research.md) R2–R4, D2, D3.

## Main export `@open-sirius/auth`

```ts
import type { Db } from "@open-sirius/db";
import type { MiddlewareHandler } from "hono";

export const ROLES = ["admin", "ad-ops", "advertiser"] as const;
export type Role = (typeof ROLES)[number];
/** Roles that act on every advertiser account (ADR 0011). */
export const CROSS_ACCOUNT_ROLES: readonly Role[]; // ["admin", "ad-ops"]
export function isRole(value: unknown): value is Role;

/** What a service sees per request. No email: services don't need it. */
export interface Principal {
  readonly userId: string;
  readonly role: Role;
  /** Organization IDs (= advertiser account IDs) the user is a member of, ascending. */
  readonly accountIds: readonly string[];
}

/** Pure. admin and ad-ops: any account; advertiser: only member accounts. */
export function canAccessAccount(principal: Principal, accountId: string): boolean;

export interface AuthSettings {
  /** The console's public URL, e.g. http://localhost:3000. Same value on every side (cookie name). */
  baseURL: string;
  /** At least 32 characters. Same value on every side. */
  secret: string;
}

/** Thrown by both factories for a missing or invalid setting. Message names the setting, never the value. */
export class AuthConfigError extends Error { readonly setting: "baseURL" | "secret" }

// ---- Issuer: console only ----

export interface AuthIssuer {
  /** Better Auth's fetch handler for /api/auth/*. */
  handler(req: Request): Promise<Response>;
  /** Resolves the caller's session (refresh allowed: the console is the writer). */
  session(headers: Headers): Promise<SessionCheck>;
  /** Server-side administration for the bootstrap command (research.md R9). */
  admin: AuthAdmin;
}
export function createAuthIssuer(options: AuthSettings & { db: Db }): AuthIssuer;

export interface AuthAdmin {
  createUser(input: { email: string; name: string; role: Role; password: string }): Promise<{ userId: string }>;
  setRole(email: string, role: Role): Promise<void>;
  setPassword(email: string, password: string): Promise<void>;
  createAccount(input: { name: string; slug: string }): Promise<{ accountId: string }>;
  addMember(email: string, accountSlug: string): Promise<void>;
  removeMember(email: string, accountSlug: string): Promise<void>;
  list(): Promise<{ users: { userId: string; email: string; role: Role | null; accountSlugs: string[] }[] }>;
}
/** Thrown by AuthAdmin for an unknown email/slug, a duplicate, or an invalid role. */
export class AuthAdminError extends Error { readonly code: "not_found" | "duplicate" | "invalid_role" | "weak_password" }

// ---- Checker: campaign-api, reporting-api, onboarding ----

export type SessionCheck =
  | { readonly kind: "ok"; readonly principal: Principal }
  /** No cookie, malformed or forged cookie, expired, revoked, banned user. */
  | { readonly kind: "none" }
  /** Database unreachable, timed out, or refused (e.g. permission denied). */
  | { readonly kind: "unavailable"; readonly cause: unknown };

/** The port. Never throws; never writes. */
export interface SessionChecker {
  check(headers: Headers): Promise<SessionCheck>;
}

/**
 * Read-only checker: disableSessionRefresh, deferSessionRefresh, no cookie cache, getSession with
 * disableRefresh. `db` MUST be opened with the read-only credentials (AUTH_DATABASE_URL).
 * A user whose role is not in ROLES resolves to ok with that user… no: resolves to `forbidden` at the
 * guard — see `requireRole`; internally such users get `role: null` and every guard answers 403.
 */
export function createSessionChecker(options: AuthSettings & { db: Db }): SessionChecker;

// ---- Hono middleware ----

export type AuthVariables = { principal: Principal };

/**
 * 401 { error: "unauthorized" } on none; 503 { error: "auth_unavailable" } + retry-after: 5 on
 * unavailable or when the check exceeds timeoutMs (default 2_000). Wraps the check in the
 * `auth.session.check` span (attributes auth.outcome, auth.role). Logs unavailable at warn with the
 * error name only.
 */
export function requireSession(
  checker: SessionChecker,
  options?: { timeoutMs?: number; log?: { warn(msg: string, fields?: Record<string, unknown>): void } },
): MiddlewareHandler<{ Variables: AuthVariables }>;

/** 403 { error: "forbidden" } unless c.var.principal.role is one of `roles`. Must follow requireSession. */
export function requireRole(...roles: Role[]): MiddlewareHandler<{ Variables: AuthVariables }>;

/** Response bodies, for clients and tests. */
export type AuthErrorBody = { error: "unauthorized" } | { error: "forbidden" } | { error: "auth_unavailable" };
```

Note on unknown roles: internally the checker carries `role: Role | null`; `Principal.role` is only
ever a `Role`. A user with an unknown role resolves to `{ kind: "ok" }` with a principal whose
`role` cannot pass any guard: implemented by resolving such users to a distinct internal result that
`requireSession` maps to 403 `forbidden` (never 401, never 200). Tests pin this (spec Edge Cases).

## Test-only export `@open-sirius/auth/testing`

Never imported by production code (`packages/auth/src/boundaries.test.ts`).

```ts
/** Map from cookie value to principal. `cookieFor(p)` returns a Cookie header value. */
export class InMemorySessionChecker implements SessionChecker {
  constructor(options?: { unavailable?: boolean });
  add(principal: Principal): { cookie: string };
  revoke(cookie: string): void;
  setUnavailable(value: boolean): void;
  check(headers: Headers): Promise<SessionCheck>;
}

/** Full Better Auth on the memory adapter: an issuer and a checker sharing one store. */
export function createTestAuth(options?: Partial<AuthSettings>): Promise<{
  issuer: AuthIssuer;
  checker: SessionChecker;
  /** Creates the user (and accounts/memberships), signs in through issuer.handler, returns the Cookie header. */
  signIn(input: { email?: string; role: Role; accountSlugs?: string[] }): Promise<{ cookie: string; userId: string; accountIds: string[] }>;
}>;

/** Registers bun:test cases: ok/none/unavailable, revoked, role change and membership change visible on next check. */
export interface SessionCheckerFixture {
  checker: SessionChecker;
  /** Returns a cookie for a fresh session of a user with that role and memberships. */
  sessionFor(input: { role: Role | "unknown"; accountIds?: string[] }): Promise<{ cookie: string; userId: string }>;
  revoke(cookie: string): Promise<void>;
  setRole(userId: string, role: Role): Promise<void>;
  /** Makes the backing store unreachable, or returns false if the fixture can't (test is skipped). */
  breakStore(): Promise<boolean>;
  cleanup(): Promise<void>;
}
export function sessionCheckerContract(name: string, make: () => Promise<SessionCheckerFixture>): void;

export const TEST_AUTH_SECRET: string; // 32+ chars, test-only
```

`package.json` exports: `{ ".": "./src/index.ts", "./testing": "./src/testing/index.ts" }`.

## HTTP surface served by the issuer (console, `/api/auth/*`)

Better Auth's own endpoints; the console uses only these, and R1.2+ may rely on them:

| Method | Path | Used by |
|---|---|---|
| POST | `/api/auth/sign-in/email` | Sign-in page (`{ email, password }`) |
| POST | `/api/auth/sign-out` | Nav |
| GET | `/api/auth/get-session` | Route guard |
| GET | `/api/auth/organization/list` | Nav (account names) |
| POST | `/api/auth/sign-up/email` | Refused (sign-up disabled) |

Cookie: `sirius.session_token` (`__Secure-sirius.session_token` on https), HTTP-only, SameSite=Lax,
signed with `BETTER_AUTH_SECRET`.
