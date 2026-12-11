import { createService, every } from "@open-sirius/obs";

// MOCK(R0.5, R4.1): always ready. Real: ready only when Postgres (job table) and MinIO are reachable
// (R0.5) and ffmpeg is installed (R4.1).
const { app, log } = createService("media-worker");

// MOCK(R4.1): this endpoint has no real counterpart. campaign-api enqueues transcode jobs; R4.1 removes
// this route (ARCHITECTURE.md#6-creative-upload-and-renditions).
app.post("/jobs/transcode", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { creativeId?: unknown } | null;
  const creativeId = body?.creativeId;
  if (typeof creativeId !== "string" || creativeId === "") {
    return c.json({ error: "missing required JSON field: creativeId" }, 400);
  }
  return c.json({ jobId: "mock-job-1", creativeId }, 202);
});

/** Starts the background loop. Timers never start on import. */
export function start(): () => void {
  // MOCK(R4.1): the tick only logs. Real: claims transcode jobs from the job table, transcodes the source
  // from MinIO with ffmpeg and EBU R128 loudness normalization, writes renditions to MinIO and reports
  // them to campaign-api (ARCHITECTURE.md#6-creative-upload-and-renditions).
  return every(
    15_000,
    () => log.info("mock tick: would claim a transcode job, run ffmpeg + EBU R128 loudnorm", { mock: true }),
    log,
  );
}

export { app, log };
