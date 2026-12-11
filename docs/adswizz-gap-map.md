# AdsWizz gap map

How open-sirius compares with AdsWizz and SiriusXM Media, the platform it is modeled on, and
which roadmap entry covers each capability. Researched December 2026.

- **AdsWizz side:** adswizz.com product pages and its Platform Updates archive, SiriusXM press
  releases and trade press. These are vendor claims and haven't been tested.
- **open-sirius side:** [ROADMAP.md](../ROADMAP.md). When an entry's scope changes, update its
  row here.
- **Status:**
  - **MVP**: an R0–M5 entry.
  - **Post-MVP**: an entry in the [post-MVP milestones](../ROADMAP.md#post-mvp), M6–M11.
  - **Out of scope**: excluded on purpose.
- **Nothing is built yet.** Every app runs on `MOCK(Rx.y)` code, so even MVP entries are design,
  not working software.

## Findings

- **The MVP covers the core loop.** It plans direct-sold serving, VAST, targeting, frequency
  caps, pacing, budgets, live-stream insertion (SSAI), loudness normalization, the OpenRTB
  exchange, deals, `burl`, supply transparency, consent, reports and the ledger.
- **The post-MVP milestones cover everything else:**
  - **M6** Forecasting and guaranteed sales
  - **M7** Podcast monetization
  - **M8** Formats and creative, including synthetic voice
  - **M9** Data, identity and measurement
  - **M10** Publisher reach: SDKs, more stream protocols, multi-region
  - **M11** Yield, money and enterprise access
- **Podcasts are the weakest area of the MVP.** It only counts downloads from CDN logs (R4.4).
  M7 adds download-time insertion, episode targeting and forecasting, host-read ads, RAD,
  listener ad preferences and hosting. M8 adds video episodes.
- **Forecasting unblocks the most.** It is the biggest direct-sold gap. M6 adds forecasting,
  reservations, predictive pacing and programmatic guaranteed deals, and both M7 episode
  forecasts and M11 yield optimization build on it.
- **AI moves from data to creative and context.** AdsWizz uses AI for creative: synthetic voices,
  dynamic creatives and voice replicas. M5 uses AI for data onboarding. M8 adds synthetic voices
  and talent-approved voice replicas, and M9 adds transcript-based suitability. All of it runs
  offline, never on the hot path.
- **AdsWizz doesn't publish these, so open-sirius decides them itself:**
  - VAST and OpenRTB versions
  - SCTE-35 and HLS cue handling
  - Loudness targets
  - Consent-string handling
  - Header bidding
  - Floor mechanics
  - Throughput and latency figures
- **Only open-sirius has these:**
  - AI data onboarding with evals (M5)
  - OpenTelemetry tracing to SigNoz
  - Campaign snapshot rollback in seconds
  - An open-source codebase

## Coverage

| Area | MVP | Post-MVP | Out of scope |
|---|---|---|---|
| Ad serving and insertion | 10 | 8 | 0 |
| Programmatic | 4 | 5 | 1 |
| Podcasts | 1 | 9 | 0 |
| Formats and creative | 0 | 6 | 0 |
| Measurement, data and identity | 6 | 7 | 0 |
| Self-serve, tooling and operations | 5 | 3 | 2 |
| **Total** | **26** | **38** | **3** |

## Capabilities

Out of scope: the buy side (AudioMatic DSP, AudioGO buying), per [capabilities.md](capabilities.md#not-covered-yet) item 9, and satellite broadcast.

### Ad serving and insertion

| Capability | AdsWizz / SiriusXM Media | open-sirius | Status |
|---|---|---|---|
| Direct-sold ad server | AudioServe: trafficking, campaigns, line items, creative rotation ([source](https://www.adswizz.com/audioserve/)) | R1.1 model, R1.5 selection in ad-server (p99 < 15 ms) | MVP |
| VAST audio responses | Player-agnostic delivery. VAST and DAAST versions not published ([source](https://adswizz.com/publishers/insertion-suite/)) | VAST 4.x with signed tracking URLs (R1.5); wrappers for RTB wins (R3.2) | MVP |
| Zone and daypart targeting | Time of day, app, station or genre ([source](https://www.adswizz.com/audioserve/)) | Zone and time of day (R1.5); day-parts in the campaign time zone (R2.3) | MVP |
| Geo and device targeting | Geo/GPS, device, app ([source](https://adswizz.com/publishers/insertion-suite/)) | Country/region from geo-IP, device from user agent (R1.6) | MVP |
| Weather, mood and genre targeting | Weather, music genre, mood (January 2024), podcast context ([source](https://www.adswizz.com/category/platform-updates/page/3/)) | R9.4 Content and environment targeting | Post-MVP |
| Frequency caps | Per listener across sessions or within an episode; AudioMax caps per advertiser ([source](https://www.adswizz.com/audioserve/)) | fc:{listener} counters from clean impressions, failing open (R2.2) | MVP |
| Pacing | Predictive pacing: forecasts traffic from history ([source](https://www.adswizz.com/audioserve/)) | Even pacing via a throttle controller (R2.3). Not predictive | MVP |
| Budget enforcement | Part of AudioServe trafficking ([source](https://www.adswizz.com/audioserve/)) | Budget leases with a documented overspend bound (R2.4) | MVP |
| Competitive separation | Competitive conflict prevention in Ad Quality Controls ([source](https://www.adswizz.com/category/platform-updates/page/3/)) | Category separation within a break (R1.5) | MVP |
| Live stream insertion (SSAI) | Real-time insertion and replacement in live simulcast and on-demand ([source](https://adswizz.com/publishers/insertion-suite/)) | HLS ad-break detection and stitching (R4.2) | MVP |
| Any protocol, any CDN | Any input/output protocol, any CDN or player; geo-blocked alternative streams ([source](https://adswizz.com/publishers/insertion-suite/)) | R10.5 More stream protocols | Post-MVP |
| Ad pods and dynamic sequencing | Pre/mid/post-roll, ad break management, sequencing ([source](https://adswizz.com/publishers/insertion-suite/)) | R8.3 Ad pods and sequencing | Post-MVP |
| Companion display | Display synced to the audio ad ([source](https://adswizz.com/publishers/insertion-suite/)) | R8.2 Companion display | Post-MVP |
| Creative transcoding and loudness | Ad audio transcoded to match the content ([source](https://adswizz.com/publishers/insertion-suite/)) | ffmpeg renditions with EBU R128 loudness (R4.1) | MVP |
| Ad quality and creative approval | Category and domain exclusions, creative preview and approval (Nov 2023) ([source](https://www.adswizz.com/category/platform-updates/page/3/)) | R8.1 Creative review and ad quality | Post-MVP |
| Client-side SDK | Mobile and smartwatch SDK, player-independent metadata, OM-certified ([source](https://adswizz.com/publishers/insertion-suite/)) | R10.1 Web player SDK; R10.2 Mobile SDKs | Post-MVP |
| SDK device signals | Headphones, volume, Bluetooth, motion and GPS as targeting signals ([source](https://adswizz.com/publishers/insertion-suite/)) | R10.3 SDK device signals | Post-MVP |
| Multi-region deployment | VMs, bare metal or cloud; redundant inputs, masters and edges ([source](https://adswizz.com/publishers/insertion-suite/)) | R10.6 Multi-region | Post-MVP |

### Programmatic

| Capability | AdsWizz / SiriusXM Media | open-sirius | Status |
|---|---|---|---|
| SSP / exchange | AudioMax SSP plus AdsWizz Marketplace (streaming and podcast) ([source](https://www.adswizz.com/?p=11967)) | OpenRTB 2.6 fan-out within tmax, circuit breakers (R3.1, R3.2) | MVP |
| Private deals and floors | Supply Packs, per-channel and per-deal pricing ([source](https://www.adswizz.com/?p=11967)) | pmp.deals and floors in the snapshot (R3.3). No Supply Packs | MVP |
| Billing notice on play | Not documented ([source](https://www.adswizz.com/?p=11967)) | burl fired only on clean impressions (R3.4) | MVP |
| Supply transparency | sellers.json at supply.adswizz.com, about 690 sellers ([source](https://supply.adswizz.com/sellers.json)) | schain, sellers.json endpoint, ads.txt guidance (R3.5) | MVP |
| Programmatic guaranteed | Reserved premium inventory bought and sold automatically (May 2024) ([source](https://www.adswizz.com/category/platform-updates/page/2/)) | R6.5 Programmatic guaranteed | Post-MVP |
| Yield optimization | A yield engine across direct and programmatic ([source](https://www.adswizz.com/?p=11967)) | R11.1 Floor and yield optimization | Post-MVP |
| Controlled data sharing | Seller sets how transparent each buyer's view is ([source](https://www.adswizz.com/?p=11967)) | R11.2 Buyer packages and data controls | Post-MVP |
| Major DSP integrations | Amazon DSP (Sept 2025), The Trade Desk, Basis ([source](https://investor.siriusxm.com/news-events/press-releases/detail/2206/amazon-ads-and-siriusxm-media-announce-new-programmatic)) | R11.3 DSP integrations | Post-MVP |
| Universal ID passthrough | UID2, ID5, EUID, Utiq; LiveRamp RampID at the SSP (May 2026) ([source](https://www.adswizz.com/from-identity-signals-to-real-activation-why-rampid-matters-for-audio/)) | R9.1 Universal IDs | Post-MVP |
| Audio DSP | AudioMatic: direct, PMP, PG and open auction buying ([source](https://www.adswizz.com/advertisers/)) | open-sirius is not a DSP ("Not covered yet" #9) | Out of scope |

### Podcasts

| Capability | AdsWizz / SiriusXM Media | open-sirius | Status |
|---|---|---|---|
| Podcast dynamic ad insertion | DAI into downloads and live streams since 2012 ([source](https://www.adswizz.com/how-publishers-can-maximize-podcast-revenue-with-smarter-adtech/)) | R7.1 Podcast catalog and ad markers; R7.2 Download-time ad insertion | Post-MVP |
| IAB Podcast Measurement 2.x | Certified on v2.2 (May 2025) ([source](https://www.adswizz.com/adswizz-is-certified-with-iab-podcast-measurement-2-2/)) | Counting from CDN logs to 2.x rules (R4.4). No certification audit | MVP |
| Remote Audio Data (RAD) | Supported in Ad Insertion since 2018–19 ([source](https://www.adswizz.com/category/platform-updates/page/5/)) | R7.5 Podcast listener signals | Post-MVP |
| Future episode targeting and forecasting | Episodes targetable once scheduled; forecasts follow cadence (Apr 2025) ([source](https://www.adswizz.com/revolutionize-your-audio-ads-with-enhanced-future-episode-targeting-and-forecasting/)) | R7.3 Episode targeting and forecasting | Post-MVP |
| Host-read ads | Programmatic, scripted host-read campaigns across shows (Oct 2023) ([source](https://www.adswizz.com/category/platform-updates/page/3/)) | R7.4 Host-read ads | Post-MVP |
| Contextual and brand suitability | Barometer episode-level suitability, pre-bid in the SSP (Mar 2026); transcription-based contextual ([source](https://www.adswizz.com/?p=16085)) | R9.3 Contextual and brand suitability | Post-MVP |
| Pre-release episode evaluation | Episodes classified before release (Jul 2026) ([source](https://www.adswizz.com/tag/podcast-advertising/)) | R9.3 Contextual and brand suitability | Post-MVP |
| Podcast hosting CMS | Simplecast: hosting, players, analytics, API, YouTube publishing ([source](https://simplecast.com/features)) | R7.6 Podcast hosting | Post-MVP |
| Video podcasts | HLS video on Apple Podcasts with companion banners (Mar and Nov 2026) ([source](https://podnews.net/press-release/adswizz-video-monetization)) | R8.7 Video and rewarded formats | Post-MVP |
| Listener ad preferences | One-tap ad preferences for listeners ([source](https://www.adswizz.com/about-adswizz/)) | R7.5 Podcast listener signals | Post-MVP |

### Formats and creative

| Capability | AdsWizz / SiriusXM Media | open-sirius | Status |
|---|---|---|---|
| Interactive ads | ShakeMe (motion) and voice-response ads through the SDK ([source](https://www.adswizz.com/voice-ads-a-primer-for-publishers/)) | R10.4 Interactive ads | Post-MVP |
| Dynamic creative optimization | DCO in AudioMatic and AudioServe (2020) ([source](https://www.adswizz.com/category/platform-updates/page/5/)) | R8.4 Dynamic creative | Post-MVP |
| Synthetic voice creatives | AI TTS with 100+ voices, variants by weather, location and more (Sept 2025) ([source](https://www.adswizz.com/instantly-scale-personalized-audio-ads-with-synthetic-voice-and-dynamic-creatives/)) | R8.5 Synthetic voice creatives | Post-MVP |
| AI voice replicas | Narrativ voice replicas in AdMaker, approved by the talent (Jun 2025) ([source](https://investor.siriusxm.com/news-events/press-releases/detail/2180/siriusxm-media-and-narrativ-team-up-on-ai-voice-replicas-in)) | R8.6 Voice replicas with talent approval | Post-MVP |
| Second-screen retargeting | Display and CTV video retargeting after audio exposure (2024, Mar 2026) ([source](https://www.adswizz.com/breaking-the-attention-barrier-with-second-screen-video-retargeting/)) | R9.9 Exposure retargeting | Post-MVP |
| Rewarded and video formats | Pandora Sponsored Listening, Video Plus ([source](https://www.siriusxmmedia.com/insights/sponsored-listening-on-pandora-what-are-the-benefits)) | R8.7 Video and rewarded formats | Post-MVP |

### Measurement, data and identity

| Capability | AdsWizz / SiriusXM Media | open-sirius | Status |
|---|---|---|---|
| Delivery reporting | Real-time revenue dashboards ([source](https://www.adswizz.com/?p=11967)) | ClickHouse rollups about 2 min behind (R1.9) | MVP |
| Pacing and revenue reports | Unified reporting with templates and schedules (May 2026) ([source](https://www.adswizz.com/simplify-audio-advertising-reporting-with-adswizz/)) | Reports and CSV export (R2.6). Scheduled reports are post-MVP (R11.5) | MVP |
| GIVT filtering | TAG Certified Against Fraud (2019) ([source](https://www.adswizz.com/category/platform-updates/page/4/)) | Dedupe plus known bots and data-center IPs (R1.8) | MVP |
| SIVT and accreditation | TAG certified; IAS audio verification on Pandora ([source](https://prnewswire.com/news-releases/ias-announces-audio-ad-verification-certified-for-use-on-pandoras-platform-301583407.html)) | R9.5 Rate-based SIVT; R9.6 Open Measurement and verification | Post-MVP |
| SSAI listener headers | Server-side events reported for the listener ([source](https://adswizz.com/publishers/insertion-suite/)) | Trusted forwarded IP and user agent, filtered (R4.3) | MVP |
| Open Measurement | First SDK certified by IAB Tech Lab for audibility (Feb 2021) ([source](https://www.adswizz.com/category/platform-updates/page/4/)) | R9.6 Open Measurement and verification | Post-MVP |
| Attribution | Pixel-based, cross-device audio attribution ([source](https://www.adswizz.com/adswizz-audio-attribution-solution-delivers-positive-results-for-advertisers/)) | R9.7 Conversion attribution | Post-MVP |
| Brand lift and MMM partners | Veritonic, Claritas, Nielsen, Ipsos, Innovid ([source](https://www.siriusxmmedia.com/insights/the-digital-audio-guide-to-measuring-ad-effectiveness)) | R9.8 Partner measurement and clean rooms | Post-MVP |
| Consent signals | Not documented publicly | TCF 2.2 and GPP parsing, passed to DSPs (R2.1, R3.1) | MVP |
| Listener identity | AudioID (2022), privacy-enabled device IDs ([source](https://adexchanger.com/audio/sxm-media-intros-an-audio-identifier-because-cookieless)) | First-party ID, then IP + UA fallback (R2.1). Weak by design | MVP |
| Audience segments | Permutive (Jun 2026), Custom Audiences, Comscore, NumberEight ([source](https://www.adswizz.com/category/platform-updates/page/2/)) | R9.2 Audience segments | Post-MVP |
| Clean rooms and identity graphs | LiveRamp, Tapad (Experian) ([source](https://www.experian.com/blogs/marketing-forward/tapad-part-of-experian-and-adswizz-partner-to-enable-digital-identity-resolution-across-audio-ad-campaigns/)) | R9.8 Partner measurement and clean rooms | Post-MVP |
| Data-subject deletion | Not documented publicly | R9.10 Privacy operations | Post-MVP |

### Self-serve, tooling and operations

| Capability | AdsWizz / SiriusXM Media | open-sirius | Status |
|---|---|---|---|
| Ad-ops console | AudioServe Campaign Manager UI ([source](https://www.adswizz.com/audioserve/)) | Console campaign pages (R1.2) | MVP |
| Sign-in, orgs and roles | Not documented publicly | Better Auth with admin, ad-ops and advertiser roles (R0.8). SSO is post-MVP (R11.7) | MVP |
| Inventory forecasting | 90-day AudioServe forecast, manual adjustments (Dec 2023) ([source](https://www.adswizz.com/?p=9849)) | R6.1 Inventory forecast; R6.2 Forecasts in the console | Post-MVP |
| Self-serve buying | AudioGO: $250 minimum, reach forecast, pixel (GA 2020) ([source](https://www.audiogo.com/pricing)) | Buy side is out of scope | Out of scope |
| Self-serve creative tool | AdMaker; Canva banners in AudioGO ([source](https://www.adswizz.com/category/platform-updates/page/4/)) | R11.6 Self-serve creative builder | Post-MVP |
| Billing ledger | Billing across geographies in AudioMax ([source](https://www.adswizz.com/?p=11967)) | Daily immutable ledger per account time zone (R2.5) | MVP |
| Invoicing and multi-currency | Multi-currency revenue collection ([source](https://www.adswizz.com/?p=11967)) | R11.4 Invoicing and multi-currency | Post-MVP |
| Reporting API | AudioGO reporting API ([source](https://www.audiogo.com/pricing)) | reporting-api over ClickHouse (R1.9) | MVP |
| Data onboarding | Not an AdsWizz product | AI-proposed mappings with evals and human review (M5) | MVP |
| Training and certification | Digital Audio Advertising Certification (2019) ([source](https://www.adswizz.com/about-adswizz/)) | Not a software feature | Out of scope |
