# Contract: event payloads, field rules and canonical model

- **Home:** `packages/schema` (constitution V: "Event payloads, canonical model, hot-path request
  parameters"). Draft here; tasks T008–T012 move it to `packages/schema/src/` (`fields.ts`, `model.ts`,
  `events.ts`, `json-schema.ts`, re-exported from `src/index.ts`) and replace this file's code blocks
  with links.
- **Providers:** `packages/schema`. **Consumers:** `packages/events` (typed topics, token claims),
  `packages/api` (inputs), `decisioning`, `testkit`, `openrtb` (types); later `tracker` (R1.7),
  `log-ingest` (R4.4), `stream-workers` (R1.8), ClickHouse tables (R1.9, mirroring the JSON Schema).
- **Contract test:** `packages/schema/src/events.contract.test.ts` exports `beaconEventExamples`
  (valid and invalid) and `describeBeaconEventContract(accept)`; it runs here against the schema and in
  `packages/events` against encode/decode (T020). R1.7, R1.8 and R4.4 run it against their own code.
- **Choice and alternatives:** [research.md R1, R11](../research.md#r11-design-it-twice-event-payload-schemas-home-packagesschema).

## Field rules (`fields.ts`)

```ts
import { z } from "zod";

/** Entity IDs (advertiser, campaign, line item, creative, zone, deal). */
export const Id = z.string().regex(/^[A-Za-z0-9._:-]{1,64}$/);
export type Id = z.infer<typeof Id>;

/** Event IDs: UUIDv7 from packages/events, or the R4.4 podcast rule. Same alphabet as Id. */
export const EventId = z.string().regex(/^[A-Za-z0-9._:-]{1,64}$/);
export type EventId = z.infer<typeof EventId>;

/** Listener ID from packages/identity (R2.1), or the app's first-party ID until then. */
export const ListenerId = z.string().min(1).max(128);

/** Integer micros of the account currency, >= 0 (ADR 0010). */
export const Micros = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export type Micros = z.infer<typeof Micros>; // number
export const MICROS_PER_UNIT = 1_000_000;

/** Integer milliseconds since the Unix epoch. */
export const EpochMillis = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/** ISO 8601 timestamp with Z or an offset, e.g. "2027-03-01T00:00:00Z". */
export const Timestamp = z.iso.datetime({ offset: true });

/** Calendar date "YYYY-MM-DD". */
export const IsoDate = z.iso.date();

/** IANA time zone name accepted by Intl.DateTimeFormat, e.g. "America/New_York". */
export const TimeZone = z.string().min(1).refine(isTimeZone, "unknown time zone");

export const BEACON_TYPES = ["impression", "start", "firstQuartile", "midpoint", "thirdQuartile", "complete", "click", "error"] as const;
export const BeaconType = z.enum(BEACON_TYPES);
export type BeaconType = z.infer<typeof BeaconType>;
export function isBeaconType(value: string): value is BeaconType;

export const BeaconSource = z.enum(["client", "ssai", "podcast-log"]);
export type BeaconSource = z.infer<typeof BeaconSource>;

/** Textual IPv4 or IPv6 address. */
export const IpAddress = z.union([z.ipv4(), z.ipv6()]);
```

## Canonical model (`model.ts`)

Same names and fields as today's interfaces (FR-002); R1.1 extends them. Each is `export const X =
z.object({...}); export type X = z.infer<typeof X>;`.

| Schema | Fields (rule) |
|---|---|
| `Advertiser` | `id` Id, `name` string ≥ 1, `category` string ≥ 1 |
| `Campaign` | `id` Id, `advertiserId` Id, `name` string ≥ 1, `timezone` TimeZone, `startsAt` Timestamp, `endsAt` Timestamp |
| `FrequencyCap` | `count` int ≥ 1, `windowSeconds` int ≥ 1 |
| `LineItem` | `id`, `campaignId`, `advertiserId` Id; `category` string ≥ 1; `zoneIds` Id[]; `priority` int ≥ 1; `cpmMicros`, `budgetMicros` Micros; `frequencyCap?` FrequencyCap; `creativeIds` Id[] |
| `Creative` | `id`, `lineItemId` Id; `mediaUrl` URL; `mimeType` string ≥ 1; `durationSeconds` number > 0 |
| `Deal` | `id` Id; `floorCpmMicros` Micros; `seats` string[] |

## Beacon event (`events.ts`)

The value of `beacons.raw` and `beacons.clean` (subjects `beacons.raw-value`, `beacons.clean-value`).

```ts
export const BeaconEvent = z.object({
  eventId: EventId,
  beaconType: BeaconType,
  source: BeaconSource,
  /** Advertiser account: the tenant of ClickHouse's sort key and the billing account. */
  advertiserId: Id,
  lineItemId: Id,
  creativeId: Id,
  zoneId: Id,
  listenerId: ListenerId,
  /** Per-impression price from the token (ADR 0010). */
  priceMicros: Micros,
  /** Token issue time; sets the ClickHouse partition and billing day (ADR 0009). */
  issuedAt: EpochMillis,
  /** When tracker (or log-ingest) received it. */
  receivedAt: EpochMillis,
  /** The listener's address: the peer IP, or the forwarded one from a trusted SSAI caller (R4.3). */
  ip: IpAddress,
  /** "" when the client sent none. At most 1,024 characters. */
  userAgent: z.string().max(1024),
  /** DSP billing notice for RTB wins; fired by stream-workers on impression only (R3.4). */
  burl: z.url().max(2048).optional(),
});
export type BeaconEvent = z.infer<typeof BeaconEvent>;
```

Shape changes from today's interface: adds `advertiserId` and `issuedAt`; `receivedAt` becomes
`EpochMillis` (was an ISO string); `ip` and `userAgent` become required. No code produces it yet.

## JSON Schema export (`json-schema.ts`)

```ts
/** Every event payload with a registry subject, by stable document name. */
export const EVENT_PAYLOADS = { "beacon-event": BeaconEvent } as const;
export type EventPayloadName = keyof typeof EVENT_PAYLOADS;

/** Pure. z.toJSONSchema(schema, { target: "draft-07" }) plus "$id": "https://open-sirius.dev/schemas/<name>.json" and "title". */
export function jsonSchemaFor(name: EventPayloadName): Record<string, unknown>;
```

- Committed copies: `packages/schema/json-schema/<name>.json` (2-space JSON, trailing newline).
  `json-schema.test.ts` fails when a committed copy differs from `jsonSchemaFor(name)` or a file has no
  payload; the message says to regenerate with `bun packages/schema/scripts/write-json-schema.ts` and
  review the diff.
- Closed content model (`additionalProperties: false`); decoders still ignore unknown fields (Zod
  strips them), so older consumers accept newer additive data.

## Examples (in `events.contract.test.ts`)

Valid (each must parse and round-trip equal):
- `impression-client`: every required field, `burl` absent, IPv4, non-empty user agent.
- `complete-ssai-ipv6`: IPv6, empty user agent.
- `impression-rtb-burl`: with `burl`.
- `price-zero`: `priceMicros: 0` (house ad).

Invalid (each must be rejected, the test names the expected failing path):
- `price-float` (`priceMicros: 1.5`), `price-negative` (`-1`), `beacon-type-unknown` (`"view"`),
- `event-id-missing`, `event-id-too-long` (65 chars), `event-id-bad-char` (`"a b"`),
- `received-at-iso-string` (`"2027-01-01T00:00:00Z"`), `ip-invalid` (`"999.1.1.1"`),
- `user-agent-too-long` (1,025 chars), `source-unknown` (`"server"`), `burl-not-url`.

## Compatibility

Changing `BeaconEvent` after R1.7 ships: only additive optional fields, consumers deployed first
(backward-transitive subjects, research.md R2). Anything else is a new topic or a migration plan in the
changing feature's spec.
