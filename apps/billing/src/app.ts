import { createService, every } from "@open-sirius/obs";

// MOCK(R0.5): always ready. Real: ready only when Postgres and ClickHouse are reachable
// (ARCHITECTURE.md#4-pacing-and-billing).
const { app, log } = createService("billing");

// MOCK(R2.5): echoes the date; nothing is read or written. Real: recomputes `date` from the ClickHouse
// raw tables grouped by (event_id, beacon_type) and appends ledger entries, plus adjustment entries for
// late corrections (docs/adr/0009-billing-from-deduplicated-events.md).
app.post("/close", (c) => {
  const date = c.req.query("date");
  if (!date) return c.json({ error: "missing required query param: date (YYYY-MM-DD)" }, 400);
  return c.json({ date, status: "mock-closed", ledgerEntries: 0 }, 202);
});

/** Starts the daily schedule. Timers never start on import. */
export function start(): () => void {
  // MOCK(R2.5): a flat 24 h interval that only logs. Real: runs the close per account time zone after
  // local midnight plus a grace period at least as long as the token's maximum age, as a job-table job
  // (docs/adr/0009-billing-from-deduplicated-events.md, ARCHITECTURE.md#4-pacing-and-billing).
  return every(
    24 * 60 * 60 * 1000,
    () => log.info("mock daily close tick: would recompute and close yesterday into the ledger", { mock: true }),
    log,
  );
}

export { app, log };
