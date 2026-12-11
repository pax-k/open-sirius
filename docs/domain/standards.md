# Standards

Which industry specs open-sirius implements, which parts of them it uses, and where in the code they live. Check details against the current published version of each spec before implementing; the summaries here are for orientation. Terms are defined in the [glossary](glossary.md). When work is scheduled is in [ROADMAP.md](../../ROADMAP.md); the Roadmap entry column only names the entries.

## Summary

| Standard | Body | Used for | Where | Roadmap entry |
|---|---|---|---|---|
| VAST 4.x | IAB Tech Lab | Telling players which ad to play and which beacons to fire | `packages/vast`, `ad-server` | [R0.1](../../ROADMAP.md#r0-foundations) (golden fixtures), [R1.5](../../ROADMAP.md#m1-direct-sold-loop), [R3.2](../../ROADMAP.md#m3-programmatic) (wrappers) |
| OpenRTB 2.6 | IAB Tech Lab | Auctions with DSPs | `packages/openrtb`, `rtb-gateway` | [R3.1, R3.2](../../ROADMAP.md#m3-programmatic) (deals R3.3, `burl` R3.4) |
| SupplyChain object | IAB Tech Lab | Declaring every seller in the path | `packages/openrtb` | [R3.5](../../ROADMAP.md#m3-programmatic) |
| ads.txt / app-ads.txt, sellers.json | IAB Tech Lab | Supply transparency | A `sellers.json` endpoint (owning app chosen in R3.5's plan); ads.txt files are hosted by publishers, open-sirius only gives guidance | [R3.5](../../ROADMAP.md#m3-programmatic) |
| TCF 2.2 | IAB Europe | GDPR consent | `packages/identity`, request parsing | [R2.1](../../ROADMAP.md#m2-delivery-control) (passed to DSPs in [R3.1](../../ROADMAP.md#m3-programmatic)) |
| GPP | IAB Tech Lab | US state privacy consent | `packages/identity`, request parsing | [R2.1](../../ROADMAP.md#m2-delivery-control) (passed to DSPs in [R3.1](../../ROADMAP.md#m3-programmatic)) |
| MRC Invalid Traffic Detection and Filtration Guidelines | MRC | Definitions of GIVT and SIVT | `stream-workers` | [R1.8](../../ROADMAP.md#m1-direct-sold-loop) (GIVT only; rate-based SIVT [R9.5](../../ROADMAP.md#m9-data-identity-and-measurement)) |
| IAB/ABC International Spiders and Bots List | IAB, ABC UK | Known-bot user agents for GIVT filtering | `stream-workers`, `log-ingest` | [R1.8](../../ROADMAP.md#m1-direct-sold-loop), [R4.4](../../ROADMAP.md#m4-audio-delivery) |
| SSAI forwarded device headers (VAST 4.1+ guidance) | IAB Tech Lab | Passing the listener's IP and user agent through an SSAI server | `ssai-stitcher`, `tracker` | [R4.3](../../ROADMAP.md#m4-audio-delivery) |
| IAB Podcast Measurement 2.x | IAB Tech Lab | Counting podcast downloads and listeners | `log-ingest` | [R4.4](../../ROADMAP.md#m4-audio-delivery) |
| EBU R128 | EBU | Loudness normalization of creatives | `media-worker` | [R4.1](../../ROADMAP.md#m4-audio-delivery) |
| HLS | IETF RFC 8216 | Live audio streams and ad-break markers | `ssai-stitcher` | [R4.2](../../ROADMAP.md#m4-audio-delivery) |
| SIMID | IAB Tech Lab | Interactive ads | Passed through in VAST, rendered by the SDKs | [R10.4](../../ROADMAP.md#m10-publisher-reach) |
| OMID | IAB Tech Lab | Third-party measurement scripts | `Verification` in VAST | [R9.6](../../ROADMAP.md#m9-data-identity-and-measurement) |

## VAST 4.x

- **Why 4.x:** VAST 4.1 absorbed DAAST, the old audio-specific spec, so one format covers audio.
- **What we produce:**
  - `InLine` ads with audio `MediaFile` renditions.
  - `Impression`, `Error` and `TrackingEvents` (start, firstQuartile, midpoint, thirdQuartile, complete). The beacon types we record are `BEACON_TYPES` in `packages/schema`.
  - Optional companion banners ([R8.2](../../ROADMAP.md#m8-formats-and-creative)).
- **Wrappers:** for programmatic wins, the DSP may return its own VAST in `adm`. We wrap it so our beacons still fire. Wrapper depth is checked on the returned `adm` only; `rtb-gateway` never fetches wrapped VAST ([R3.2](../../ROADMAP.md#m3-programmatic)).
- **Macros:** expand the standard macros (`[TIMESTAMP]`, `[CACHEBUSTING]`, `[ERRORCODE]` and so on) in `packages/vast`.
- **Tracking URLs:** every URL carries the signed tracking token (`event_id`, issue time, line item, price and, for RTB wins, the DSP's `burl`). Its format and maximum age live in `packages/events` ([R0.6](../../ROADMAP.md#r0-foundations)); see [ADR 0006](../adr/0006-event-keying-and-dedupe.md) and [ADR 0009](../adr/0009-billing-from-deduplicated-events.md).

## OpenRTB 2.6

| Field | Use |
|---|---|
| `imp.audio` | Audio impression: duration limits, MIME types, protocols, position in the break |
| `imp.bidfloor` | Floor price, converted from micros at the `rtb-gateway` boundary ([ADR 0010](../adr/0010-money-as-integer-micros.md)) |
| `imp.pmp.deals` | Deals with their own floors and allowed buyers |
| `source.schain` | SupplyChain object, a first-class field since 2.6 |
| `tmax` | Deadline for the bid response: the remaining deadline minus the safety margin, per [Constitution Principle I](../../.specify/memory/constitution.md#i-hot-path-stays-hot) (`min(own timeout, remaining − margin)`) |
| `regs`, `user.consent`, GPP fields | Privacy signals passed to DSPs |
| `seatbid.bid.price` | CPM as a decimal; converted to micros at the `rtb-gateway` boundary ([ADR 0010](../adr/0010-money-as-integer-micros.md)) |
| `seatbid.bid.nurl` | Win notice, called when the bid wins the auction |
| `seatbid.bid.burl` | Billing notice, called **only when the ad plays** (from `stream-workers`) |
| `seatbid.bid.lurl` | Loss notice, optional, sampled |
| `seatbid.bid.adm` | The ad markup: VAST XML |

## Supply transparency

- **ads.txt / app-ads.txt:** each publisher hosts these files on its own domain and lists open-sirius as an authorized seller. open-sirius doesn't serve them; R3.5 provides guidance for publishers. Buyers check them before bidding.
- **sellers.json:** open-sirius serves one endpoint listing the publishers it sells for. Which app owns it is decided in R3.5's plan.
- **SupplyChain:** each bid request includes the chain of sellers, so buyers can match it against the two files above.

## Privacy

- **TCF 2.2** (Europe): read the TC string from the request.
- **GPP** (US states): read the GPP string and section IDs.
- **Both:** pass the signals unchanged to DSPs in the bid request.
- **Effect on identity:** see [ARCHITECTURE.md Listener identity](../../ARCHITECTURE.md#listener-identity).
- What is not covered yet is listed in [capabilities](../capabilities.md#not-covered-yet).

## Invalid traffic

- **MRC IVT guidelines** define GIVT (identifiable with lists and simple rules) and SIVT (needs analysis across events). From [R1.8](../../ROADMAP.md#m1-direct-sold-loop), `stream-workers` filters GIVT only. Rate-based SIVT is [R9.5](../../ROADMAP.md#m9-data-identity-and-measurement).
- **IAB/ABC International Spiders and Bots List** is the known-bot user-agent list. `stream-workers` uses it in R1.8, and `log-ingest` uses it for podcast downloads in R4.4.
- **Bot and data-center IP lists** are reference data: they come from files, env or MinIO ([Constitution Principle III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)) and load at startup or in the background, never per event. R1.8's plan picks the sources and the refresh interval.

## IAB Podcast Measurement 2.x

`log-ingest` turns CDN download logs into impressions following the guidelines. How a download maps to a line item and an `event_id` (there is no `ad-server` decision or signed token) is decided by the ADR that [R4.4](../../ROADMAP.md#m4-audio-delivery) starts with. The main rules:
- Count a download only when enough of the file was delivered, measured by byte ranges.
- Combine the partial requests from one listener into a single download.
- Filter known bots and data centers.
- Dedupe repeat downloads from the same IP + user agent within a time window.

Take the exact thresholds and windows from the current version of the guidelines and keep them in config, so they can change without a code change.

## EBU R128

`media-worker` normalizes every creative to the target integrated loudness and true peak, using ffmpeg's `loudnorm` filter. The targets live in config. Streaming platforms often use targets a little louder than the broadcast value of −23 LUFS.

## HLS

- `ssai-stitcher` reads live playlists and detects ad-break markers (for example `EXT-X-CUE-OUT` / `EXT-X-CUE-IN` or `EXT-X-DATERANGE`).
- It requests a decision from `ad-server` and swaps the break's segments for ad segments.
- Its server-side beacons follow [ARCHITECTURE.md flow 3](../../ARCHITECTURE.md#3-events) and [R4.3](../../ROADMAP.md#m4-audio-delivery). The listener's IP and user agent travel in the device headers from the VAST 4.1+ SSAI guidance, `X-Device-IP` and `X-Device-User-Agent` (`X-Forwarded-For` is the older form). Their values must match the original ad request. Check the exact header list against the current VAST text before implementing R4.3.
