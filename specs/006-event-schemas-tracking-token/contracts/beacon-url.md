# Contract: beacon URL parameters

- **Home:** `packages/schema` (constitution V: "hot-path request parameters (ad request, beacon URL)").
  Draft here; task T013 moves it to `packages/schema/src/beacon-url.ts`, re-exported from
  `src/index.ts`.
- **Providers:** `ad-server` builds URLs (R1.5); `ssai-stitcher` calls them (R4.2/R4.3).
  **Consumer:** `tracker` parses them (R1.7). `apps/sim` (test tooling) may build them.
- **Contract test:** `packages/schema/src/beacon-url.contract.test.ts` exports `beaconQueryExamples` and
  `describeBeaconUrlContract({ build?, parse? })`, run here against this module; R1.5 runs the build side
  against `ad-server`'s VAST URLs, R1.7 the parse side against `tracker`.
- **Choice and alternatives:** [research.md R12](../research.md#r12-design-it-twice-beacon-url-parameters-home-packagesschema).

```ts
/** tracker's beacon path. */
export const BEACON_PATH = "/t";

/** Upper bound of `tk`. packages/events' token encoder refuses to produce anything longer. */
export const BEACON_TOKEN_MAX_LENGTH = 2048;

/** URL-safe alphabet of `tk` (base64url plus "."); no percent-encoding is ever needed. */
export const BEACON_TOKEN_PATTERN = /^[A-Za-z0-9_.-]+$/;

export const BeaconQuery = z.object({
  b: BeaconType,
  tk: z.string().min(1).max(BEACON_TOKEN_MAX_LENGTH).regex(BEACON_TOKEN_PATTERN),
});
export type BeaconQuery = z.infer<typeof BeaconQuery>;

/**
 * Pure. `${trackerBaseUrl without trailing "/"}${BEACON_PATH}?b=${b}&tk=${tk}`.
 * Throws TypeError if b is not a beacon type or tk breaks the rules above (an issuer bug, never input).
 */
export function beaconUrl(trackerBaseUrl: string, b: BeaconType, tk: string): string;

export type BeaconQueryResult =
  | { ok: true; b: BeaconType; tk: string }
  | { ok: false; reason: "unknown-beacon-type" | "malformed" };

/**
 * Pure, never throws. Reads only `b` and `tk`; other parameters are ignored.
 * - "unknown-beacon-type": exactly one non-empty `b` that is not a BeaconType, and `tk` otherwise valid.
 * - "malformed": `b` or `tk` missing, empty or repeated; `tk` too long or outside the alphabet.
 */
export function parseBeaconQuery(params: URLSearchParams): BeaconQueryResult;
```

When both `b` is unknown and `tk` is invalid, the result is `malformed` (one rule, checked in the
examples).

## Examples (in `beacon-url.contract.test.ts`)

| Name | Query | Result |
|---|---|---|
| `every-type` | `b=<each of BEACON_TYPES>&tk=v1.dev.e30.AAAA` | ok, same `b` and `tk` |
| `extra-params` | `b=start&tk=v1.dev.e30.AAAA&e=405&cb=123` | ok |
| `b-missing` | `tk=v1.dev.e30.AAAA` | malformed |
| `b-empty` | `b=&tk=v1.dev.e30.AAAA` | malformed |
| `b-repeated` | `b=start&b=complete&tk=v1.dev.e30.AAAA` | malformed |
| `b-unknown` | `b=view&tk=v1.dev.e30.AAAA` | unknown-beacon-type |
| `b-wrong-case` | `b=Impression&tk=v1.dev.e30.AAAA` | unknown-beacon-type |
| `tk-missing` | `b=start` | malformed |
| `tk-repeated` | `b=start&tk=a&tk=b` | malformed |
| `tk-too-long` | `b=start&tk=<2,049 × "a">` | malformed |
| `tk-bad-char` | `b=start&tk=a%20b` | malformed |
| `both-bad` | `b=view&tk=` | malformed |

Build: `beaconUrl("http://localhost:4002/", "impression", "v1.dev.e30.AAAA")` →
`http://localhost:4002/t?b=impression&tk=v1.dev.e30.AAAA`.

These examples check the URL rule only; whether `tk` is a valid token is `packages/events`' check.
