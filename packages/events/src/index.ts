/**
 * Signed tracking token, dedupe keys and window, and the producer interface for Kafka.
 *
 * Pure: no (crypto, clock)
 * Contract home for: signed tracking token; Kafka topic names, keys and DLQ rules (constitution V)
 * Roadmap: R0.2, R0.6, R1.7, R1.8
 *
 * See docs/adr/0006-event-keying-and-dedupe.md. Topic names still live in packages/schema (`TOPICS`)
 * until R0.6 moves them here.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { BeaconType, Id, Micros } from "@open-sirius/schema";

/** Everything tracker needs to record a beacon, signed by ad-server so tracker stays stateless. */
export interface TrackingContext {
  eventId: Id;
  lineItemId: Id;
  creativeId: Id;
  zoneId: Id;
  listenerId: string;
  priceMicros: Micros;
  issuedAt: number;
  burl?: string;
}

export function newEventId(): Id {
  return crypto.randomUUID();
}

function hmac(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest().subarray(0, 16);
}

/** `base64url(json).base64url(hmac)`, safe to put in a URL query. */
export function signTracking(ctx: TrackingContext, secret: string): string {
  const body = Buffer.from(JSON.stringify(ctx)).toString("base64url");
  return `${body}.${hmac(body, secret).toString("base64url")}`;
}

/**
 * Returns the context if the signature is valid, otherwise undefined.
 * MOCK(R0.6): no maximum-age check, and the token carries no maximum age. Real: the token has
 * event_id, issue time and maximum age, and verification rejects expired tokens
 * (docs/adr/0009-billing-from-deduplicated-events.md).
 */
export function verifyTracking(token: string, secret: string): TrackingContext | undefined {
  const [body, sig] = token.split(".");
  if (!body || !sig) return undefined;
  const expected = hmac(body, secret);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString()) as TrackingContext;
  } catch {
    return undefined;
  }
}

export function dedupeKey(eventId: Id, beaconType: BeaconType): string {
  return `${eventId}:${beaconType}`;
}

/**
 * Bounded, time-limited set of keys already seen, kept per partition in stream-workers.
 * Layer 1 of dedupe; ClickHouse ReplacingMergeTree is layer 2.
 */
export class DedupeWindow {
  private readonly seenAt = new Map<string, number>();

  constructor(
    private readonly maxEntries = 100_000,
    private readonly ttlMs = 10 * 60_000,
  ) {}

  /** True if the key is a duplicate; otherwise records it and returns false. */
  isDuplicate(key: string, now = Date.now()): boolean {
    const at = this.seenAt.get(key);
    if (at !== undefined && now - at < this.ttlMs) return true;
    this.seenAt.delete(key);
    this.seenAt.set(key, now);
    this.evict(now);
    return false;
  }

  get size(): number {
    return this.seenAt.size;
  }

  private evict(now: number): void {
    for (const [key, at] of this.seenAt) {
      if (this.seenAt.size <= this.maxEntries && now - at < this.ttlMs) break;
      this.seenAt.delete(key);
    }
  }
}

export interface Envelope<T> {
  topic: string;
  key: string;
  value: T;
  producedAt: string;
}

export interface Producer {
  send<T>(topic: string, key: string, value: T): Promise<void>;
}

/**
 * In-process stand-in for Kafka. Messages don't leave the process.
 * MOCK(R0.2): test double in the main export. Production code must not import it. Real: a
 * producer/consumer wrapper on the Kafka client R0.2 picks; R0.2 moves this class to this package's
 * `testing` export (docs/capabilities.md#open-risks).
 */
export class InMemoryBus implements Producer {
  private readonly handlers = new Map<string, ((e: Envelope<unknown>) => void)[]>();
  readonly counts = new Map<string, number>();

  async send<T>(topic: string, key: string, value: T): Promise<void> {
    const envelope: Envelope<unknown> = { topic, key, value, producedAt: new Date().toISOString() };
    this.counts.set(topic, (this.counts.get(topic) ?? 0) + 1);
    for (const handler of this.handlers.get(topic) ?? []) handler(envelope);
  }

  subscribe<T>(topic: string, handler: (e: Envelope<T>) => void): void {
    const list = this.handlers.get(topic) ?? [];
    list.push(handler as (e: Envelope<unknown>) => void);
    this.handlers.set(topic, list);
  }
}
