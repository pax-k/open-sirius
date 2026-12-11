/**
 * Canonical model, event payloads and hot-path request parameters.
 *
 * Pure: yes
 * Contract home for: event payloads, canonical model, hot-path request parameters (ad request,
 * beacon URL) (constitution V)
 * Roadmap: R0.6, R1.1, R3.3
 *
 * Money is integer micros everywhere (docs/adr/0010-money-as-integer-micros.md). `TOPICS` moves to
 * packages/events in R0.6.
 * MOCK(R0.6): plain TypeScript types. Real: Zod schemas, with JSON Schema exported to the Redpanda
 * registry; packages/api inputs move onto them.
 */

export type Id = string;

/** Money in micro-units of the currency: 1 USD = 1_000_000 micros. Avoids float rounding in billing. */
export type Micros = number;

export const MICROS_PER_UNIT = 1_000_000;

export interface Advertiser {
  id: Id;
  name: string;
  /** Used for competitive separation, e.g. "auto", "telecom". */
  category: string;
}

export interface Campaign {
  id: Id;
  advertiserId: Id;
  name: string;
  /** IANA time zone used for pacing and day-parting, e.g. "America/New_York". */
  timezone: string;
  startsAt: string;
  endsAt: string;
}

export interface FrequencyCap {
  count: number;
  windowSeconds: number;
}

export interface LineItem {
  id: Id;
  campaignId: Id;
  advertiserId: Id;
  category: string;
  zoneIds: Id[];
  /** 1 is the highest priority (e.g. guaranteed direct-sold). */
  priority: number;
  cpmMicros: Micros;
  budgetMicros: Micros;
  frequencyCap?: FrequencyCap;
  creativeIds: Id[];
}

export interface Creative {
  id: Id;
  lineItemId: Id;
  mediaUrl: string;
  mimeType: string;
  durationSeconds: number;
}

export interface Deal {
  id: Id;
  floorCpmMicros: Micros;
  /** DSP seats allowed to bid on this deal. */
  seats: string[];
}

export const BEACON_TYPES = [
  "impression",
  "start",
  "firstQuartile",
  "midpoint",
  "thirdQuartile",
  "complete",
  "click",
  "error",
] as const;

export type BeaconType = (typeof BEACON_TYPES)[number];

export function isBeaconType(value: string): value is BeaconType {
  return (BEACON_TYPES as readonly string[]).includes(value);
}

export type BeaconSource = "client" | "ssai" | "podcast-log";

export interface BeaconEvent {
  eventId: Id;
  beaconType: BeaconType;
  lineItemId: Id;
  creativeId: Id;
  zoneId: Id;
  listenerId: string;
  priceMicros: Micros;
  source: BeaconSource;
  receivedAt: string;
  ip?: string;
  userAgent?: string;
  /** DSP billing notice, present for RTB wins; fired by stream-workers on impression only. */
  burl?: string;
}

/** Kafka topic names. Keys: see docs/adr/0006-event-keying-and-dedupe.md. */
export const TOPICS = {
  beaconsRaw: "beacons.raw",
  beaconsClean: "beacons.clean",
  auctions: "auctions",
  dlq: (topic: string) => `dlq.${topic}`,
} as const;
