/**
 * Authentication for control-plane APIs.
 *
 * Pure: no
 * Contract home for: none
 * Roadmap: R0.8 (console sign-in); service-to-service auth is Later
 *
 * MOCK(R0.8): accepts `Authorization: Bearer dev` as a development principal. Real: Better Auth
 * sessions (docs/adr/0011-better-auth-for-control-plane.md). The dev token stays until then.
 */

export interface Principal {
  id: string;
  tenantId: string;
  roles: string[];
}

const DEV_PRINCIPAL: Principal = { id: "dev-user", tenantId: "dev-tenant", roles: ["admin"] };

export function authenticate(req: Request): Principal | undefined {
  return req.headers.get("authorization") === "Bearer dev" ? DEV_PRINCIPAL : undefined;
}

export function unauthorized(): Response {
  return Response.json({ error: "unauthorized", hint: "MOCK auth: send Authorization: Bearer dev" }, { status: 401 });
}

/** Wraps a handler so it only runs for an authenticated principal. */
export function withAuth<R extends Request>(handler: (req: R, principal: Principal) => Response | Promise<Response>) {
  return (req: R) => {
    const principal = authenticate(req);
    return principal ? handler(req, principal) : unauthorized();
  };
}
