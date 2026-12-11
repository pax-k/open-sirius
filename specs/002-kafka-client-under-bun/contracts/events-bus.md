# Contract: event bus producer and consumer

- **Home:** `packages/events` (constitution V: "Kafka topic names, keys and DLQ rules" live there; the
  producer/consumer interface is the same seam, "the provider's package"). Draft here; task T008 moves it
  to `packages/events/src/bus.ts` (types, errors, `partitionForKey`), re-exported from `src/index.ts`.
- **Providers:** `@open-sirius/events/kafka` (chosen client), `@open-sirius/events/testing`
  (`InMemoryBus`, test double).
- **Consumers (later entries):** `tracker` (R1.7), `log-ingest` (R4.4) produce; `stream-workers` (R1.8)
  produces and consumes; `rtb-gateway` (R3.3) produces; `onboarding` (R5.4) as decided there; R0.6 wraps
  it with typed topics.
- **Contract test:** `describeBusConformance` (below), run by `packages/events/src/bus.contract.test.ts`
  against `InMemoryBus` and by `packages/events/src/kafka/kafka.integration.test.ts` against the client.
- **Choice and alternatives:** [research.md R8](../research.md#r8-design-it-twice-the-bus-contract-home-packagesevents).

## Main entry: `@open-sirius/events`

No Kafka library is imported by this entry point.

```ts
/** Text headers, for example W3C `traceparent` (R0.7). Names are case-sensitive. */
export type Headers = Readonly<Record<string, string>>;

export interface ProduceRecord {
  readonly topic: string;
  /** Required and non-empty: every topic is keyed (ARCHITECTURE.md#kafka-topics). Sent as UTF-8. */
  readonly key: string;
  /** Opaque bytes; encoding is R0.6's. */
  readonly value: Uint8Array;
  readonly headers?: Headers;
}

export interface ProduceAck {
  readonly topic: string;
  readonly partition: number;
  /** int64 as a decimal string. */
  readonly offset: string;
}

export interface SendOptions {
  /** Settle within this many ms; defaults to the producer's sendTimeoutMs. Must be > 0. */
  readonly timeoutMs?: number;
}

export interface Producer {
  /** Resolves once broker metadata is fetched; rejects with DeliveryError("unavailable") at connectTimeoutMs. Idempotent. */
  connect(): Promise<void>;
  /** True after connect() resolved and before close() was called. */
  isReady(): boolean;
  /**
   * Resolves only after an acks=all acknowledgment. Rejects with DeliveryError:
   * timeout (retriable), unavailable (retriable), rejected (not retriable: empty key, too large,
   * unknown topic when the client can tell, authorization), closed (not retriable: close() called, or send before connect()).
   */
  send(record: ProduceRecord, options?: SendOptions): Promise<ProduceAck>;
  /** Waits up to closeTimeoutMs for outstanding acks, rejects the rest as "closed", releases all background work. Idempotent. */
  close(): Promise<void>;
}

export interface TopicPartition {
  readonly topic: string;
  readonly partition: number;
}

export interface ConsumedMessage extends TopicPartition {
  /** int64 as a decimal string. */
  readonly offset: string;
  /** UTF-8 decoded; "" when a foreign producer sent a null key. */
  readonly key: string;
  /** Empty when a foreign producer sent a null value. */
  readonly value: Uint8Array;
  /** UTF-8 decoded; never dropped. */
  readonly headers: Headers;
  /** Broker or producer timestamp, ms since epoch. */
  readonly timestamp: number;
}

export interface ConsumerHandlers {
  /** One message at a time per partition, in offset order. Its offset is stored only after this resolves. */
  onMessage(message: ConsumedMessage): Promise<void>;
  /** Before the first message of each newly assigned partition. */
  onAssigned?(partitions: readonly TopicPartition[]): void | Promise<void>;
  /** After the last message of each revoked partition was handled and stored, before release. Also on stop(). */
  onRevoked?(partitions: readonly TopicPartition[]): void | Promise<void>;
}

export interface Consumer {
  /**
   * Connects, joins the group, subscribes and delivers until stop() (then resolves) or a handler
   * failure (then rejects with ConsumerHandlerError, offset not stored). Rejects with
   * DeliveryError("unavailable") if it can't connect within connectTimeoutMs. Call once.
   */
  run(handlers: ConsumerHandlers): Promise<void>;
  /** True while joined to the group. */
  isReady(): boolean;
  /** Finishes the in-flight message, commits stored offsets, leaves the group, releases background work. Idempotent. */
  stop(): Promise<void>;
}

export type DeliveryFailureReason = "timeout" | "unavailable" | "rejected" | "closed";

/** Never carries keys, values or header values in its message (FR-009). */
export class DeliveryError extends Error {
  readonly name: "DeliveryError";
  readonly reason: DeliveryFailureReason;
  readonly retriable: boolean; // true for timeout and unavailable
  readonly topic: string | undefined;
}

export class ConsumerHandlerError extends Error {
  readonly name: "ConsumerHandlerError";
  readonly topic: string;
  readonly partition: number;
  readonly offset: string;
  readonly cause: unknown;
}

/** Java client default partitioner: toPositive(murmur2(utf8(key))) % partitions. partitions must be an integer >= 1. */
export function partitionForKey(key: string, partitions: number): number;
```

`Envelope<T>` and the old `Producer.send<T>(topic, key, value)` are removed (no importers outside the
package today).

## Kafka entry: `@open-sirius/events/kafka`

The only module that imports the Kafka client library (or, if Pandaproxy wins, the only module that talks
to Pandaproxy).

```ts
export interface KafkaClientOptions {
  /** host:port list; apps read it from KAFKA_BROKERS. */
  readonly brokers: readonly string[];
  /** The service name, for broker logs and quotas. */
  readonly clientId: string;
  /** Defaults to 10_000. */
  readonly connectTimeoutMs?: number;
  /** Defaults to 5_000. */
  readonly closeTimeoutMs?: number;
}

export interface KafkaProducerOptions extends KafkaClientOptions {
  /** Default per-send limit and the client's delivery timeout. Defaults to 5_000. */
  readonly sendTimeoutMs?: number;
  /** Batching delay, 0–50 ms. Defaults to 1. */
  readonly lingerMs?: number;
}

export interface KafkaConsumerOptions extends KafkaClientOptions {
  readonly groupId: string;
  readonly topics: readonly string[];
  /** Where a group with no stored offset starts. Defaults to false (latest). */
  readonly fromBeginning?: boolean;
}

/** Throws TypeError on invalid options (empty brokers or clientId, out-of-range numbers). Does not connect. */
export function createKafkaProducer(options: KafkaProducerOptions): Producer;
export function createKafkaConsumer(options: KafkaConsumerOptions): Consumer;

/** "host:port,host:port" → list; throws TypeError naming the bad entry. */
export function parseBrokers(value: string): string[];
```

Fixed settings the caller can't override (research.md R3, R4): `acks=all`, `enable.idempotence=true`,
`partitioner=murmur2_random`, `message.timeout.ms = sendTimeoutMs`, `enable.auto.offset.store=false`,
`auto.offset.reset` from `fromBeginning`. Topics are never auto-created by the client
(`allow.auto.create.topics=false`).

## Testing entry: `@open-sirius/events/testing`

Never imported by production code (constitution VII).

```ts
export interface InMemoryBusOptions {
  /** Partitions per topic, default 1. Records are placed with partitionForKey. */
  readonly partitions?: number;
}

export class InMemoryBus {
  constructor(options?: InMemoryBusOptions);
  /** Topics must be created before use; send to an unknown topic rejects "rejected". */
  createTopic(name: string, partitions?: number): void;
  deleteTopic(name: string): void;
  producer(): Producer;
  consumer(options: { groupId: string; topics: readonly string[]; fromBeginning?: boolean }): Consumer;
  /** Everything appended to a topic, for assertions. */
  records(topic: string): readonly ConsumedMessage[];
}

/** What the conformance suite needs from a bus implementation. */
export interface BusUnderTest {
  producer(): Producer;
  consumer(options: { groupId: string; topics: readonly string[]; fromBeginning?: boolean }): Consumer;
  /** Creates a uniquely named topic and returns its name. */
  createTopic(partitions: number): Promise<string>;
  deleteTopic(name: string): Promise<void>;
}

/** Registers bun:test cases C1–C10 under `describe(name)`. */
export function describeBusConformance(name: string, setup: () => Promise<BusUnderTest>): void;
```

## Conformance checks (both implementations)

| ID | Check | Spec |
|---|---|---|
| C1 | `send` before `connect()` rejects `closed`; after `connect()` `isReady()` is true; after `close()` false and `send` rejects `closed` | FR-013, US2-6 |
| C2 | `send` resolves with topic, an integer partition and a decimal offset; offsets increase per partition | FR-006 |
| C3 | An empty key, and a value over 1,000,000 bytes, each reject `rejected`, not retriable, and nothing is appended | FR-010, US2-4 |
| C4 | Send to a topic that doesn't exist rejects with `DeliveryError` reason `rejected` or `timeout` (the client may not tell them apart within the limit; the spike records which); the topic is not created | FR-022, edge cases |
| C5 | 200 records with 20 keys on a 6-partition topic: every key on `partitionForKey(key, 6)` | FR-011 |
| C6 | Headers (including an empty value and non-ASCII text) and binary values round-trip unchanged | FR-012, FR-015 |
| C7 | A `fromBeginning` group receives all N records, in offset order per partition, with all message fields | FR-015, FR-016, US3-1 |
| C8 | The handler of record K calls `stop()` without awaiting it; after `run()` resolves, a consumer in the same group receives exactly the records after the last one whose handler completed (none handled in the first run again, none skipped) | FR-017, US3-2, SC-006 |
| C9 | Handler throws on record K: `run()` rejects `ConsumerHandlerError` with that partition and offset; a restarted consumer receives record K first | FR-017, US3-3 |
| C10 | `onAssigned` is called before the first message of each partition; `onRevoked` after the last handled message, including on `stop()` | FR-018, US3-4 |

Kafka-only integration checks (not part of the shared suite because the double has no broker or group
rebalancing): a rebalance when a second group member joins (US3-4), S3 outage and recovery, S5 clean exit, S7 1,000-key partitioner check, SC-002 no loss across a broker pause
([research.md R2](../research.md#r2-spike-checks-thresholds-and-decision-rule)).

## Compatibility

New contract: no consumers exist yet. Changing a method's semantics after R1.7 or R1.8 ship is a breaking
change: update this contract in `packages/events`, the conformance suite and both implementations together.
