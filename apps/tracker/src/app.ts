import { createService } from "@open-sirius/obs";

// MOCK(R1.7): /readyz always reports ready. Real: readiness false until the Kafka producer is connected (ARCHITECTURE.md#apps).
const { app, log } = createService("tracker");

app.get("/t", (c) => {
  const beaconType = c.req.query("b");
  const token = c.req.query("tk");

  // MOCK(R1.7): only checks that `b` is present. Real: `b` must be a known beacon type (packages/schema)
  // and the token's signature and maximum age are verified (packages/events) (ARCHITECTURE.md#3-events).
  if (!beaconType) return c.json({ error: "missing beacon type (b)" }, 400);

  // MOCK(R1.7): logs the beacon instead of producing it. Real: produces to `beacons.raw` keyed by
  // event_id, replies 204 only after the ack and 503 when Kafka is down (ARCHITECTURE.md#3-events).
  log.info("beacon", { beaconType, token: token ?? null });
  return c.body(null, 204);
});

export { app, log };
