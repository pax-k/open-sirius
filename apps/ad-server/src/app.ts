import { serviceUrl } from "@open-sirius/config";
import { createService } from "@open-sirius/obs";
import { buildVast } from "@open-sirius/vast";

const { app, log } = createService("ad-server");

// MOCK(R1.5): tracking URLs carry a fixed `tk=mock`. Real: each URL carries a per-request signed token
// (event_id, issue time, maximum age; format from packages/events, R0.6) (ARCHITECTURE.md#2-ad-request).
const beacon = (type: string) => `${serviceUrl("tracker")}/t?b=${type}&tk=mock`;

app.get("/vast", (c) => {
  const zone = c.req.query("zone");
  c.header("content-type", "application/xml; charset=utf-8");

  // MOCK(R1.5): only a missing zone means no fill. Real: also no fill when no candidate passes
  // targeting, caps or pacing and no house ad applies (ARCHITECTURE.md#decision-priority).
  if (!zone) return c.body(buildVast());

  // MOCK(R1.5, R2.2, R2.4, R3.1): one hard-coded 30 s audio ad for every zone, with its media on a
  // `.invalid` host that never resolves. Real: decides from the in-memory snapshot (R1.4, R1.5), checks
  // frequency caps (R2.2) and budget leases (R2.4) in Valkey, and may call rtb-gateway within the
  // remaining deadline (R3.1) (ARCHITECTURE.md#2-ad-request).
  return c.body(
    buildVast({
      adId: "mock-ad-1",
      title: "open-sirius mock audio ad",
      mediaUrl: "https://cdn.invalid/mock/creative-30s.mp3",
      mimeType: "audio/mpeg",
      durationSeconds: 30,
      impressionUrls: [beacon("impression")],
      tracking: {
        start: [beacon("start")],
        firstQuartile: [beacon("firstQuartile")],
        midpoint: [beacon("midpoint")],
        thirdQuartile: [beacon("thirdQuartile")],
        complete: [beacon("complete")],
      },
      errorUrl: beacon("error"),
    }),
  );
});

export { app, log };
