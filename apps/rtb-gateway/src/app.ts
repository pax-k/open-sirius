import type { BidResponse } from "@open-sirius/openrtb";
import { createService } from "@open-sirius/obs";

// MOCK(R3.3): /readyz always reports ready. Real: readiness false until the snapshot (deals, floors) is loaded (ARCHITECTURE.md#apps).
const { app, log } = createService("rtb-gateway");

app.post("/openrtb2/auction", async (c) => {
  // MOCK(R3.1): `?nobid=1` forces a no-bid. Real: 204 when no DSP bids above the floor within the
  // deadline (ARCHITECTURE.md#2-ad-request).
  if (c.req.query("nobid") === "1") return c.body(null, 204);

  // MOCK(R3.1): the body is not validated; only `id` is echoed back. Real: validates the OpenRTB 2.6
  // BidRequest and rejects non-audio requests (docs/domain/standards.md#openrtb-26).
  const body: unknown = await c.req.json().catch(() => ({}));
  const id =
    typeof body === "object" && body !== null && "id" in body && typeof body.id === "string" ? body.id : "mock-request";

  // MOCK(R3.1, R3.2, R3.3, R3.4): one hard-coded bid whose `burl` is on a `.invalid` host and is never
  // fired. Real: fans out to DSPs within the deadline (R3.1), runs the auction (R3.2), enforces deals
  // and floors from the snapshot (R3.3), and passes `burl` on so stream-workers fire it only on a clean
  // impression (R3.4) (ARCHITECTURE.md#2-ad-request).
  const response: BidResponse = {
    id,
    cur: "USD",
    seatbid: [
      {
        seat: "mock-dsp",
        bid: [
          {
            id: "mock-bid-1",
            impid: "1",
            price: 12.5,
            adm: '<VAST version="4.2"/>',
            burl: "https://dsp.invalid/mock-dsp/billing?price=${AUCTION_PRICE}",
            adomain: ["example.com"],
          },
        ],
      },
    ],
  };
  return c.json(response);
});

export { app, log };
