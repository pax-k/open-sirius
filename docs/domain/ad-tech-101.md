# Ad tech 101 for audio

The minimum domain knowledge you need to work on open-sirius. Terms in **bold** are defined in the [glossary](glossary.md). The specs are covered in [standards](standards.md).

## The parties

| Party | Wants | Example role in open-sirius |
|---|---|---|
| **Advertiser** | Reach the right listeners at the right price | Owns campaigns in `campaign-api` |
| **Agency** | Plans and buys on behalf of advertisers | Same as advertiser, for many accounts |
| **DSP** (demand-side platform) | Bids on impressions for advertisers, automatically | External; called by `rtb-gateway` |
| **Exchange / SSP** (supply-side platform) | Sells publishers' impressions to many buyers through auctions | `rtb-gateway` |
| **Publisher ad server** | Decides which ad plays in each break, across direct-sold and programmatic demand | `ad-server` |
| **Publisher** | Earns as much as possible from its audience without hurting the listening experience | Streaming apps, radio streams, podcasts |
| **Measurement / verification** | Independently confirms that ads played to real people | Reads beacons; third parties are not integrated yet |

Requests flow from the listener toward the buyers. Money flows the other way, from advertisers to publishers, and the creative (the ad audio) is sent back to the listener's player.

```mermaid
flowchart LR
  listener[Listener's player] -- ad request --> adserver[Publisher ad server]
  adserver -- bid request --> exchange[Exchange / SSP]
  exchange -- bid request --> dsp[DSPs]
  dsp -- bid + creative --> exchange
  exchange -- winning ad --> adserver
  adserver -- VAST --> listener
  advertiser[Advertiser] -- money --> dsp
  dsp -. money .-> exchange
  exchange -. money .-> publisher[Publisher]
```

## How ads are sold

From most to least guaranteed:

| Model | What sets it apart | In open-sirius |
|---|---|---|
| **Direct / IO** (insertion order) | Negotiated by sales teams, outside any auction | Line items in `campaign-api` ([R1.1](../../ROADMAP.md#m1-direct-sold-loop)), served by `ad-server` ([R1.5](../../ROADMAP.md#m1-direct-sold-loop)) |
| **Programmatic guaranteed** | Like direct, but delivered through RTB plumbing | Not scheduled: guaranteed volume needs inventory forecasting ([capabilities](../capabilities.md#not-covered-yet)) |
| **Preferred deal** | One buyer gets first look at a fixed price | [R3.3](../../ROADMAP.md#m3-programmatic) decides which deal types are supported |
| **PMP** (private marketplace) | An auction limited to invited buyers | Deals with floors and allowed seats ([R3.3](../../ROADMAP.md#m3-programmatic)) |
| **Open auction** | Any buyer can bid | `rtb-gateway` without a deal ([R3.1, R3.2](../../ROADMAP.md#m3-programmatic)) |

A publisher ad server mixes all of these in one decision. Direct-sold campaigns usually get priority so they meet their commitments, and programmatic demand competes for the rest. open-sirius's order is in [ARCHITECTURE.md Decision priority](../../ARCHITECTURE.md#decision-priority).

## Money

Almost all audio is priced in **CPM**. Publishers compare demand sources by **eCPM** and **fill rate**, and protect their prices with **floors**. Advertisers need **pacing**, so a campaign doesn't spend its budget in the first hour. open-sirius stores every amount as integer **micros** ([ADR 0010](../adr/0010-money-as-integer-micros.md)).

## From ad request to invoice

A **decision** is not an **impression**. Money moves only after the ad plays and its **beacon** has been counted once.

```mermaid
sequenceDiagram
  participant P as Listener's player
  participant AS as Publisher ad server
  participant D as DSPs
  participant M as Tracking and counting
  participant B as Billing
  P->>AS: ad request
  opt programmatic demand competes
    AS->>D: bid request
    D-->>AS: bid + creative
  end
  AS-->>P: VAST with tracking URLs
  Note over P: the ad may play later, or never
  P->>M: impression and quartile beacons
  Note over M: drop duplicates and invalid traffic
  M->>D: billing notice, only for played ads
  M->>B: clean impressions
  Note over B: each day closes once, into the ledger
```

How open-sirius builds each step is in [ARCHITECTURE.md Key flows](../../ARCHITECTURE.md#key-flows).

## What makes audio different

### Delivery modes

| Mode | How the ad gets in | Measurement | open-sirius component |
|---|---|---|---|
| **Client-side insertion** | The app's player requests VAST and plays the ad itself | Player fires beacons | `ad-server`, `tracker` |
| **SSAI** (server-side ad insertion) for live streams | A server stitches the ad into the stream, so ad blockers can't remove it | The server fires beacons on the listener's behalf | `ssai-stitcher` |
| **Podcast DAI** (dynamic ad insertion) | Ads are stitched into the episode file when it's downloaded | Counted from download logs; the file may be played offline, days later, or never | `log-ingest` measures only ([R4.4](../../ROADMAP.md#m4-audio-delivery)). Insertion at download time comes post-MVP ([R7.1, R7.2](../../ROADMAP.md#m7-podcast-monetization)) |
| **Satellite / broadcast radio** | Same audio to everyone | Panels and surveys, not per-listener | Out of scope |

### Differences from display and video

- **No viewability.** There's nothing to see, so measurement is about whether the ad played: impression, start, quartiles, complete.
- **Players often fetch ads before the break.** An ad fetched isn't an ad played, so counters must use impressions, not decisions.
- **Listeners are hard to identify.** Smart speakers, car systems and podcast apps rarely have cookies or advertising IDs. IP + user agent is a common, weak fallback.
- **Loudness matters.** An ad louder than the content is a top complaint, so creatives are normalized.
- **One break, several ads.** A break holds several spots, so competitive separation and total break length matter.
- **Podcast measurement is its own standard.** IAB Podcast Measurement defines what counts as a download and how to filter bots and repeats.

## Trust and safety

- **IVT** (invalid traffic) must be filtered out before anything is counted or billed.
- **Supply transparency**: ads.txt and sellers.json let buyers check that a seller is allowed to sell a publisher's inventory.
- **Consent**: TCF 2.2 in Europe and GPP for US states carry the listener's privacy choices with every request.
- **Brand safety**: advertisers don't want to appear next to certain content. For audio, that needs speech-to-text. Not covered yet; see [capabilities](../capabilities.md).

## Where to go next

- [Glossary](glossary.md) for terms.
- [Standards](standards.md) for the specs open-sirius implements.
- [ARCHITECTURE.md](../../ARCHITECTURE.md) for how the system is built.
