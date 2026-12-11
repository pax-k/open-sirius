/**
 * sim: mock DSP for local RTB testing (ARCHITECTURE.md#apps; R3.1). Test tooling, not production code.
 */
import { createService } from "@open-sirius/obs";
import type { BidRequest, BidResponse } from "@open-sirius/openrtb";

// MOCK(R3.1): a fixed VAST 4.2 InLine ad on a `.invalid` host, so nothing is fired by accident. Real: the
// mock DSPs vary creatives, durations and tracking URLs (golden files in packages/testkit).
export const MOCK_VAST =
  '<VAST version="4.2"><Ad id="sim-ad-1"><InLine>' +
  "<AdSystem>open-sirius-sim</AdSystem><AdTitle>Sim DSP test spot</AdTitle>" +
  "<Impression><![CDATA[https://sim.invalid/impression]]></Impression>" +
  '<Creatives><Creative id="sim-creative-1"><Linear><Duration>00:00:30.000</Duration>' +
  '<MediaFiles><MediaFile delivery="progressive" type="audio/mpeg"><![CDATA[https://sim.invalid/spot-30s.mp3]]></MediaFile></MediaFiles>' +
  "</Linear></Creative></Creatives></InLine></Ad></VAST>";

export const MOCK_PRICE_CPM = 7.5;

const { app: service, log } = createService("sim");

const app = service.post("/bid", async (c) => {
  // Only the request and impression IDs are read, so the response can echo them back.
  const req = (await c.req.json().catch(() => ({}))) as Partial<BidRequest>;
  const requestId = typeof req.id === "string" ? req.id : "sim-request";
  const impId = req.imp?.[0]?.id ?? "1";

  // MOCK(R3.1, R3.3, R3.4): always bids 7.5 CPM with the same ad. Real: 4 mock DSPs (one slow) with
  // configurable prices, latency, timeouts and no-bids (R3.1), deals (R3.3) and a `burl` (R3.4)
  // (ARCHITECTURE.md#2-ad-request).
  const response: BidResponse = {
    id: requestId,
    cur: "USD",
    seatbid: [
      {
        seat: "sim-dsp-1",
        bid: [{ id: "sim-bid-1", impid: impId, price: MOCK_PRICE_CPM, adm: MOCK_VAST, adomain: ["sim.invalid"] }],
      },
    ],
  };
  return c.json(response);
});

export { app, log };
