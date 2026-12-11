import { createService, every } from "@open-sirius/obs";

// MOCK(R0.5, R1.3): always ready. Real: not ready until Postgres, MinIO and Valkey are reachable and
// the outbox poller is running (ARCHITECTURE.md#1-control-plane--hot-path).
const { app, log } = createService("snapshot-builder");

// MOCK(R1.3): a hard-coded pointer. Real: reads `snapshot:latest` from Valkey and the manifest of
// `snapshots/v{N}` from MinIO (docs/adr/0002-snapshots-in-object-storage.md).
app.get("/snapshots/latest", (c) =>
  c.json({ version: 1, path: "snapshots/v1", builtAt: "2026-12-11T00:00:00.000Z", mock: true }),
);

/** Starts the background loop. Timers never start on import. */
export function start(): () => void {
  // MOCK(R1.3): the tick only logs. Real: polls the Postgres outbox, batches changes, builds the index
  // (format in packages/decisioning), writes `snapshots/v{N}` to MinIO and sets `snapshot:latest` with a
  // pub/sub notification (ARCHITECTURE.md#1-control-plane--hot-path).
  return every(
    10_000,
    () => log.info("mock tick: would poll the outbox, build snapshots/v{N}, set snapshot:latest", { mock: true }),
    log,
  );
}

export { app, log };
