# ssai-stitcher: agent notes

Client of the hot path (not part of it): inserts ads into live HLS radio streams on the server and fires beacons for the listener. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Break handling has its own budget: decisions must arrive within the ad break's lead time, passed to `ad-server` as `x-deadline-ms` with `min(own timeout, remaining − safety margin)` ([latency budgets](../../ARCHITECTURE.md#latency-budgets), [constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)). A plan that changes break handling states that budget.
- It calls `ad-server` and `tracker` over HTTP only; it writes no state of its own ([apps](../../ARCHITECTURE.md#apps)). Never import another app's code.
- Server-side beacons must carry the listener's IP and user agent (`X-Forwarded-For`, IAB headers), or every impression looks like invalid traffic from one server (R4.3, [flow 3](../../ARCHITECTURE.md#3-events)).
- When `tracker` replies 503, retry; dedupe on `event_id` makes retries safe ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- Each dependency gets a timeout and circuit breaker from `packages/deadline` ([constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)).

## Working on it

- Roadmap: R4.2, R4.3, and R0.5 for `/readyz` ([ROADMAP.md](../../ROADMAP.md#m4-audio-delivery)). Markers: `grep -rn "MOCK(" apps/ssai-stitcher/src`.
- Tests: `bun test apps/ssai-stitcher`. Stitching against the sample stream needs the `stream` Compose profile (R4.2) and is an integration test ([testing](../../docs/testing.md#kinds-of-test)).
- Standard: [HLS](../../docs/domain/standards.md#hls). Stitched segments use R4.1's renditions.
