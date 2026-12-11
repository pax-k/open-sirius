import { createService, every } from "@open-sirius/obs";

// MOCK(R0.5): /readyz always reports ready. Real: readiness checks the stores this app reads and writes (ARCHITECTURE.md#apps).
const { app, log } = createService("stream-workers");

/** Interval between mock ticks. */
const TICK_MS = 10_000;

// MOCK(R1.8, R3.4): hard-coded zeros. Real: live counts of events consumed from `beacons.raw`, duplicates
// dropped, GIVT filtered (R1.8) and burl notices fired (R3.4) (ARCHITECTURE.md#3-events).
app.get("/status", (c) => c.json({ consumed: 0, duplicates: 0, invalid: 0, burlFired: 0, mock: true }));

/** Starts the worker loop. Returns a stop function. Timers never start on import. */
export function start(): () => void {
  // MOCK(R1.8, R2.2, R3.4): the tick only logs. Real: consumes `beacons.raw`, dedupes on
  // (event_id, beacon_type), filters GIVT and writes `beacons.clean` or `dlq.*` (R1.8; rate-based SIVT
  // is unscheduled), flushes spend and frequency-cap counters to Valkey (R2.2), and fires the DSP's
  // burl on clean impressions only (R3.4) (ARCHITECTURE.md#3-events).
  return every(TICK_MS, () => log.info("tick (mock): would consume beacons.raw, dedupe, filter IVT and flush counters"), log);
}

export { app, log };
