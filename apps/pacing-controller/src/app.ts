import { createService, every } from "@open-sirius/obs";

// MOCK(R0.5): always ready. Real: ready only when Valkey, ClickHouse and Postgres are reachable
// (ARCHITECTURE.md#4-pacing-and-billing).
const { app, log } = createService("pacing-controller");

// MOCK(R2.3): hard-coded sample line items. Real: throttles computed with packages/pacing from spend
// vs plan and written to Valkey `pace:{li}` (ARCHITECTURE.md#4-pacing-and-billing).
const MOCK_THROTTLES: Record<string, number> = {
  "li-mock-001": 1,
  "li-mock-002": 0.75,
  "li-mock-003": 0.2,
};

// MOCK(R2.3): returns the sample map. Real: reads the current `pace:{li}` values from Valkey.
app.get("/throttles", (c) => c.json({ throttles: MOCK_THROTTLES, mock: true }));

/** Starts the background loop. Timers never start on import. */
export function start(): () => void {
  // MOCK(R2.3): the tick only logs. Real: compares spend to the plan in the campaign time zone and
  // day-parts, runs the controller from packages/pacing and writes `pace:{li}`; if ClickHouse is down
  // the last throttles stay (ARCHITECTURE.md#4-pacing-and-billing).
  return every(
    30_000,
    () => log.info("mock tick: would compare spend to plan and write pace:{li} to Valkey", { mock: true }),
    log,
  );
}

export { app, log };
