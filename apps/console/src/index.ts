/**
 * Console server: Bun HTML imports bundle the React UI (CLAUDE.md "Frontend", ADR 0007),
 * and the Hono app from ./app answers /api/*, /healthz and /readyz.
 */
import { servicePort } from "@open-sirius/config";
import { app, log } from "./app";
import index from "./index.html";

const server = Bun.serve({
  port: servicePort("console"),
  routes: {
    "/api/*": (req) => app.fetch(req),
    "/healthz": (req) => app.fetch(req),
    "/readyz": (req) => app.fetch(req),
    "/*": index,
  },
  // HMR off: it crashes TanStack Router (docs/capabilities.md#open-risks). Refresh the browser after
  // edits; `bun --hot` still reloads the server.
  development: process.env.NODE_ENV !== "production" && {
    hmr: false,
    console: true,
  },
});

log.info("listening", { url: server.url.href });
