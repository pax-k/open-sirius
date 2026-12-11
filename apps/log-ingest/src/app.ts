import { createService, every } from "@open-sirius/obs";

// MOCK(R0.5): /readyz always reports ready. Real: readiness checks the stores this app reads and writes (ARCHITECTURE.md#apps).
const { app, log } = createService("log-ingest");

/** Interval between ingest runs. */
const TICK_MS = 30_000;

// MOCK(R4.4): hard-coded status. Real: the last processed CDN log object and running counts
// (ARCHITECTURE.md#3-events).
app.get("/status", (c) => c.json({ lastRunAt: null, filesProcessed: 0, mock: true }));

/** Starts the periodic ingest loop. Returns a stop function. Timers never start on import. */
export function start(): () => void {
  // MOCK(R4.4): the tick only logs. Real: reads new CDN download logs from MinIO, applies IAB Podcast
  // Measurement 2.x rules and produces impressions to `beacons.raw`
  // (docs/domain/standards.md#iab-podcast-measurement-2x). Open: how a download maps to a line item and
  // an event_id is decided by the R4.4 ADR.
  return every(
    TICK_MS,
    () => log.info("tick (mock): would read CDN download logs from MinIO and emit podcast impressions"),
    log,
  );
}

export { app, log };
