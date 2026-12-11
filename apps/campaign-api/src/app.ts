import { campaignRoutes, InMemoryCampaignStore } from "@open-sirius/api";
import { authenticate, unauthorized } from "@open-sirius/auth";
import { createService } from "@open-sirius/obs";

// MOCK(R0.5): /readyz always reports ready. Real: readiness checks the stores this app reads and writes (ARCHITECTURE.md#apps).
const { app, log } = createService("campaign-api");

// MOCK(R0.8): dev-only auth (packages/auth accepts `Authorization: Bearer dev`); reads stay open and
// every write needs a principal. Real: Better Auth sessions with tenant checks (docs/adr/0011-better-auth-for-control-plane.md).
app.use(async (c, next) => {
  if (c.req.method !== "GET" && !authenticate(c.req.raw)) return unauthorized();
  await next();
});

// MOCK(R1.1): production code imports the InMemoryCampaignStore test double; data is lost on restart.
// Real: a Postgres store (packages/db) that writes the change and its outbox row in one transaction.
// R1.1 moves the class to the `testing` export of packages/api and campaign-api stops importing it
// (ARCHITECTURE.md#1-control-plane--hot-path).
app.route("/", campaignRoutes(new InMemoryCampaignStore()));

export { app, log };
