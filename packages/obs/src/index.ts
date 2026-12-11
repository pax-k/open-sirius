/**
 * Service bootstrap (createService, serve, every) and observability shared by every app.
 *
 * Pure: no
 * Contract home for: none (defines the shared `/healthz` and `/readyz` routes)
 * Roadmap: R0.5, R0.7, R1.7 (serve() exposes requestIP)
 *
 * MOCK(R0.7): JSON logs to stdout only. Real: OpenTelemetry traces and metrics with sampling and
 * background export to the `obs` Compose profile (ARCHITECTURE.md#infrastructure-docker-compose).
 */
import { Hono } from "hono";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: Fields): void;
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields): void;
  error(msg: string, fields?: Fields): void;
}

export function logger(service: string): Logger {
  const write = (level: Level) => (msg: string, fields: Fields = {}) => {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, service, msg, ...fields });
    if (level === "error" || level === "warn") console.error(line);
    else console.log(line);
  };
  return { debug: write("debug"), info: write("info"), warn: write("warn"), error: write("error") };
}

export interface ServiceOptions {
  /** Readiness check for /readyz, e.g. "snapshot loaded". Defaults to always ready. */
  isReady?: () => boolean;
}

/**
 * A Hono app with the routes and middleware every service shares:
 * GET /healthz (liveness), GET /readyz (readiness) and request logging.
 */
export function createService(service: string, options: ServiceOptions = {}) {
  const log = logger(service);
  const isReady = options.isReady ?? (() => true);

  const app = new Hono()
    .use(async (c, next) => {
      const started = performance.now();
      await next();
      if (c.req.path !== "/healthz" && c.req.path !== "/readyz") {
        log.info("request", {
          method: c.req.method,
          path: c.req.path,
          status: c.res.status,
          ms: Math.round((performance.now() - started) * 10) / 10,
        });
      }
    })
    .get("/healthz", (c) => c.json({ service, ok: true }))
    .get("/readyz", (c) => (isReady() ? c.json({ service, ready: true }) : c.json({ service, ready: false }, 503)));

  return { app, log };
}

/** Starts a Hono app on Bun.serve. */
export function serve(app: { fetch: (req: Request) => Response | Promise<Response> }, port: number, log: Logger) {
  const server = Bun.serve({ port, fetch: app.fetch });
  log.info("listening", { url: server.url.href });
  return server;
}

/** Runs `fn` every `ms`, logging errors instead of crashing. Returns a stop function. */
export function every(ms: number, fn: () => unknown | Promise<unknown>, log: Logger): () => void {
  const timer = setInterval(async () => {
    try {
      await fn();
    } catch (err) {
      log.error("periodic task failed", { error: String(err) });
    }
  }, ms);
  return () => clearInterval(timer);
}
