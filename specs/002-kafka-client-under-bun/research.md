# Research: Kafka client under Bun (R0.2)

Phase 0 of [plan.md](plan.md). Each item: Decision, Rationale, Alternatives considered. Items marked
"verify in spike" are facts about third-party software that the spike (tasks.md Phase 3) confirms
before anything depends on them; the spike results table in R2 is filled in by the implementation run.

## R1. Candidates and order

- **Decision:** spike `@confluentinc/kafka-javascript` (Confluent's librdkafka binding, latest 1.x at
  implementation time) through its KafkaJS-compatible promise API (`KafkaJS` namespace) with librdkafka
  properties passed through. Only if a required check fails, spike Redpanda's HTTP proxy (Pandaproxy,
  REST v2 API on `PANDAPROXY_URL`, port 18082 in Compose) with plain `fetch`.
- **Rationale:** the order is fixed by the roadmap entry and the pending-decision row in
  docs/adr/README.md. librdkafka is the reference Kafka client: idempotent producer, `acks=all`,
  Java-compatible partitioner, consumer groups with cooperative or eager rebalancing. It is a Node-API
  addon, and Bun implements Node-API, but librdkafka runs its own threads and calls back into JavaScript
  through thread-safe functions, which is exactly what must be proved under Bun (verify in spike).
  The promise API is the one Confluent documents for new code and resembles KafkaJS, which keeps the
  adapter small.
- **Alternatives considered:**
  - KafkaJS: effectively unmaintained (docs/capabilities.md open risks); not evaluated.
  - The callback API of the same package (node-rdkafka style): same native core, more adapter code; the
    adapter may still drop to it for anything the promise API lacks (for example rebalance callbacks).
  - Pure-TypeScript clients: not in the roadmap entry's scope; listed as the owner's choice if both
    candidates fail (spec.md Open decisions).

## R2. Spike checks, thresholds and decision rule

Fixed before the spike runs (FR-001, FR-002). Every check runs on the Bun version pinned by R0.1
(`packageManager` in the root `package.json`), against the `core` profile's pinned Redpanda.

| ID | Check | How | Pass when | Required |
|---|---|---|---|---|
| S1 | Install | `rm -rf node_modules && bun install --frozen-lockfile` on macOS arm64 (local) and in R0.1's `clean-install` CI job (Linux x64, glibc) | The native addon installs from a prebuilt binary (no source build, no compiler) under the isolated linker, with the package listed in `trustedDependencies` | Yes |
| S2 | Conformance | `bun run test:integration` runs the shared bus conformance suite ([contracts/events-bus.md](contracts/events-bus.md)) against the adapter | Every conformance check passes, including `acks=all` acknowledgment, headers, ordering, resume, handler failure and assignment hooks | Yes |
| S3 | Outage and recovery | Integration tests: unreachable broker address; `docker compose pause redpanda` then `unpause` | Sends settle as `DeliveryError` (`timeout` or `unavailable`, retriable) within their limit + 1 s; no crash; first send after unpause succeeds on the same producer; consumer resumes (SC-003) | Yes |
| S4 | Ack latency | `bun packages/events/scripts/kafka-bench.ts latency`: 20,000 records of 512 bytes, 50 concurrent senders, 12-partition topic, default wrapper settings | p99 of send-to-ack ≤ 10 ms on the developer machine (SC-004); p50 and p999 recorded | Yes |
| S5 | Clean exit | Integration test spawns `packages/events/src/kafka/exit-probe.ts` (connect, send, consume one, close) with `Bun.spawn` | The process exits with code 0 within 5 s of `close()`/`stop()` returning; `bun test` itself exits (SC-008) | Yes |
| S6 | Soak | `kafka-bench.ts soak`: 5 min, 1,000 records/s produced and consumed in one process | No crash; 0 records lost (consumed set ⊇ acknowledged set); RSS at minute 5 ≤ 1.5 × RSS at minute 1 | Yes |
| S7 | Partitioner | Integration test: 1,000 distinct keys to a 12-partition topic | 100% on `partitionForKey(key, 12)` (R5), SC-005 | Yes |
| S8 | Compiled binary | `bun build --compile packages/events/scripts/kafka-bench.ts`, then run `latency` with 1,000 records | Informational: record whether the addon embeds, needs the `.node` file and librdkafka beside the binary, or fails | No |

**Decision rule.** All required checks pass for the native client → it is chosen. Any required check fails
→ run S2–S7 against the Pandaproxy adapter (S1 and S8 are trivially satisfied: no native code); all pass →
Pandaproxy is chosen and ADR "Kafka over Pandaproxy" is written (next free number; template
docs/adr/template.md). Both fail → stop, leave R0.2 `in-progress`, report to the owner (FR-005).
A required check that fails only because of the test machine (for example S4 on a loaded laptop) is re-run
once on an idle machine; both runs are recorded.

### Spike results (filled in by the implementation run, tasks T024 and T025)

| ID | Candidate | Measurement | Result |
|---|---|---|---|
| S1–S8 | `@confluentinc/kafka-javascript` x.y.z, Bun x.y.z, Redpanda vX | | |

**Choice:** _to be recorded_.

## R3. Producer settings

- **Decision:** the adapter sets, and does not let callers override:
  - `acks=all` (`-1`) and `enable.idempotence=true` (librdkafka then caps in-flight requests at 5 and
    retries without reordering or duplicating);
  - `partitioner=murmur2_random` (the Java client's default: murmur2 for keyed records);
  - `message.timeout.ms` = the producer's `sendTimeoutMs` (default 5,000 ms), so the client stops retrying
    when the caller has given up by default;
  - `linger.ms` = `lingerMs` (default 1 ms; callers may set it, 0–50).
  Each `send` races the delivery report against `options.timeoutMs ?? sendTimeoutMs` and rejects with
  `DeliveryError("timeout", retriable)` on expiry. Connect waits for broker metadata, limited by
  `connectTimeoutMs` (default 10,000 ms).
- **Rationale:** FR-006 to FR-008, FR-011. Idempotence removes duplicates from internal retries, which are
  invisible to dedupe metrics. A low linger keeps the ack wait within SC-004 while still batching concurrent
  beacons. A per-send limit lets R1.7 pass `min(own timeout, remaining − margin)` (constitution I) without a
  second producer. When a per-send limit is shorter than `message.timeout.ms`, the record may still be
  delivered after the caller saw a timeout; dedupe on `(event_id, beacon_type)` absorbs it (ADR 0006).
- **Alternatives considered:** librdkafka defaults (`consistent_random` CRC32 partitioner: a future
  Go/Java producer would pick other partitions; 300 s message timeout: a send could hang far beyond any
  request); exactly-once transactions (rejected by ADR 0006).
- **Verify in spike:** that the promise API accepts these librdkafka property names alongside its `kafkaJS`
  block, and that a delivery report carries partition and offset.

## R4. Consumer semantics

- **Decision:**
  - One handler per consumer; within a partition one record at a time in offset order; partitions are
    consumed one at a time by default (`partitionsConsumedConcurrently: 1`), with a `concurrency` option
    left out until a caller needs it.
  - At-least-once: `enable.auto.commit=true` with `enable.auto.offset.store=false`; the adapter stores
    `offset + 1` only after `onMessage` resolves, and commits stored offsets on `stop()`. Auto-commit interval
    stays at the client default (5 s); a crash replays at most that window, which dedupe absorbs.
  - Handler failure: the adapter does not store the offset, stops the consumer, and `run()` rejects with
    `ConsumerHandlerError` (topic, partition, offset, cause). No retry and no DLQ in the wrapper.
  - Rebalance: `onAssigned` runs before the first record of a newly assigned partition; `onRevoked` runs after
    the last record of a revoked partition was handled and its offset stored, and before the partition is
    released. Eager rebalancing (the client default) is kept.
  - `fromBeginning` (default `false`) maps to `auto.offset.reset=earliest|latest` for groups with no saved
    offset.
- **Rationale:** FR-015 to FR-018; ADR 0006 needs per-partition order for the per-partition dedupe window.
  Storing offsets manually is the librdkafka-recommended way to get at-least-once without a synchronous commit
  per record. Stopping on failure is the conservative default (spec.md Assumptions and Open decisions).
- **Alternatives considered:** commit synchronously after every record (a broker round trip per record);
  KafkaJS-style automatic retry of a failing handler (blocks a partition invisibly); cooperative-sticky
  rebalancing (fewer pauses, but more complex revocation semantics; revisit with R1.8 load numbers).
- **Verify in spike:** how the promise API exposes rebalance callbacks and manual offset storing; if it does
  not, the adapter uses the callback API for the consumer.

## R5. Partitioning contract: `partitionForKey`

- **Decision:** `packages/events` exports a pure `partitionForKey(key: string, partitions: number): number`
  equal to the Java client's `toPositive(murmur2(utf8(key))) % partitions`. It is the contract that every
  producer follows (FR-011). It is used by `InMemoryBus`, by the S7 test as the expected value, and by the
  Pandaproxy adapter if that wins (Pandaproxy accepts an explicit partition per record). Unit-tested
  against the murmur2 test vectors published in Apache Kafka's `UtilsTest`.
- **Rationale:** ADR 0006 keys `beacons.*` by `event_id` so that dedupe is local to a partition; that only
  holds if `tracker` and `log-ingest` (and any future port) agree on the partition. A pure function in the
  topic-and-key home (constitution V: `packages/events`) makes the rule testable without a broker.
- **Alternatives considered:** rely on librdkafka's setting only (untestable without a broker; nothing for
  the fallback); a custom partitioner (no other client would match it).

## R6. Package layout and entry points

- **Decision:** three entry points in `packages/events/package.json` `exports`:
  - `.` → `src/index.ts`: token, dedupe, `partitionForKey`, and the bus contract types and errors (no Kafka
    library import).
  - `./kafka` → `src/kafka/index.ts`: `createKafkaProducer`, `createKafkaConsumer`, `parseBrokers` (the only
    module that imports `@confluentinc/kafka-javascript`).
  - `./testing` → `src/testing/index.ts`: `InMemoryBus` and `describeBusConformance` (imports `bun:test`;
    never imported by production code).
  The dependency is declared in `packages/events/package.json` only (one workspace, so no catalog entry),
  and the package is added to the root `package.json` `trustedDependencies` so its install script may fetch
  the prebuilt binary.
- **Rationale:** FR-019 to FR-021. `ad-server` signs tokens with this package and must not load a native
  Kafka addon to do so; unit tests of apps importing tokens stay free of native code (SC-007).
- **Alternatives considered:** one entry point (every importer loads librdkafka); a separate
  `packages/kafka` workspace (splits the Kafka contract from its home, constitution V).

## R7. Pandaproxy fallback design (only if R2 sends us there)

- **Decision:** the same `./kafka` entry point and the same contract, implemented over `fetch`:
  - produce: `POST /topics/{topic}` with `application/vnd.kafka.binary.v2+json`, one record per call, explicit
    `partition` from `partitionForKey` (partition count from `GET /topics/{topic}`, cached per topic and
    refreshed on error), `AbortSignal.timeout` for the send limit; the response's partition and offset form
    the ack. Pandaproxy's produce ack level must be `-1` (all); verify in spike and set it in Compose if not
    the default.
  - consume: REST consumer groups (`POST /consumers/{group}`, subscription, `GET .../records`,
    `POST .../offsets` after each handled record), polling with a short timeout.
  - headers: Pandaproxy's REST v2 does not carry record headers (verify in spike); if it can't, the ADR
    states that R0.7's trace propagation over Kafka becomes impossible and FR-012 is unmet, which counts as a
    required-check failure for Pandaproxy too.
- **Rationale:** smallest adapter that keeps the contract; one HTTP call per beacon fits a 10 ms ack wait
  locally (verify with S4).
- **Consequences if chosen:** no idempotent producer (internal retries may duplicate; dedupe absorbs it);
  one more Redpanda component on the hot path; the ADR records all of this.

## R8. Design It Twice: the bus contract (home `packages/events`)

Requirement: R1.7 must produce one keyed record and learn, within a deadline, whether it is durable; R1.8
must consume per partition, at least once, with assignment events; R0.6 will layer typed topics (names, key
rules, Zod payloads, maybe registry framing) on top; R0.7 needs headers for trace context; tests need a
deterministic double. Decisions to hide: client library, librdkafka settings, offset storage, rebalance
mechanics, error codes.

| | A. Generic JSON send (today's `Producer.send<T>(topic, key, value)`) | B. Byte records, handler-object consumer (chosen) | C. Typed topic descriptors (`send(topic: Topic<T>, value)`) | D. Async-iterator consumer (`for await (const m of consumer)`) |
|---|---|---|---|---|
| Public surface | Smallest producer; consumer undefined | `Producer` (4 methods), `Consumer` (3), two records, two errors | Producer plus `Topic<T>` (name, key function, codec) | Like B for the producer; consumer is an iterator plus `commit(m)` |
| Hidden behavior | Serialization (JSON) inside transport | Client, acks, idempotence, partitioner, offset storage, rebalance order | All of B plus encoding and key derivation | Client, but offset commit is pushed to callers |
| Dependency direction | Transport decides encoding that R0.6 owns | Encoding stays above the transport; R0.6 builds on it | Defines topic names and key rules now, which R0.6 owns | Same as B |
| Error semantics | Only "throws" | Typed `DeliveryError` (reason, retriable), `ConsumerHandlerError` | As B, plus codec errors | Commit forgotten or done early silently breaks at-least-once |
| Testability | Easy, but JSON hides byte-level issues | Conformance suite runs on the double and the real client | Needs R0.6 schemas to test | Harder to fake rebalance ordering |
| Tradeoff | Blocks registry framing; no headers | Callers encode bytes until R0.6 adds typed helpers | Premature; overlaps R0.6's scope | Flexible, but every caller re-implements the safe pattern |

**Choice: B.** It hides every client decision behind a small surface, keeps encoding and topic definitions
for R0.6 (which can wrap B with typed topics without changing it), carries headers for R0.7, and makes
at-least-once the wrapper's job rather than each caller's. A loses on encoding ownership and headers; C
pre-empts R0.6; D moves the hardest invariant (store offset only after success) to callers.

## R9. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow | Down | Where stated |
|---|---|---|---|
| Redpanda, producer side | `send` rejects with `timeout` at its limit; R1.7 maps it to 503 | `connect` rejects at `connectTimeoutMs`; `isReady()` false; `send` rejects `unavailable` or `timeout`; recovers on its own when the broker returns | Existing ARCHITECTURE.md failure-policy row "Kafka (from `tracker`)" |
| Redpanda, consumer side | Handler keeps pace with what arrives; lag grows | Client reconnects indefinitely; nothing handled meanwhile; resumes from stored offsets; nothing lost within retention | **New row** proposed for ARCHITECTURE.md failure policy ("Kafka (to consumers)"), added by task T035 |
| Native addon (`@confluentinc/kafka-javascript`) | n/a | Missing prebuilt binary for a platform: install fails (CI `clean-install` red). Crash inside the addon kills the process; S5/S6 are the evidence it doesn't under normal use | spec.md Edge Cases; docs/capabilities.md row updated by T037 |
| GitHub release download at install (prebuilt binary) | Slow install | Install fails; re-run is the recovery; no silent source build in CI (no compiler) | spec.md Edge Cases |
| Pandaproxy (only if chosen) | `fetch` aborts at the send limit → `timeout` | `unavailable`; consumers poll again with backoff | The ADR written in that case |

None of these is called per request in this entry. `tracker` (R1.7) calls the producer per beacon and adds
the circuit breaker from `packages/deadline` there (constitution VI).

## R10. Latency budget (Principle I)

No per-request code changes in this entry: **no change to the beacon budget (p99 < 30 ms including the Kafka
ack) or any other budget.** The wrapper will be on the beacon path from R1.7, so S4 measures its share in
advance: ack wait p99 ≤ 10 ms locally. The wrapper adds no I/O besides the produce itself and allocates no
timers beyond one per send. Spans and histograms come from R0.7; R1.7 proves the end-to-end p99.

## R11. Testing

- **Unit** (`bun test`, no infrastructure): `partitionForKey` against Kafka's murmur2 vectors; the bus
  conformance suite against `InMemoryBus` (`src/bus.contract.test.ts`); pure helpers of the adapter: option
  validation and defaults, the librdkafka config builder (asserts `acks`, idempotence, partitioner, timeouts
  can't be overridden), error mapping from client error codes to `DeliveryError` reasons, `parseBrokers`;
  a check that `src/index.ts` and `src/testing/index.ts` don't import the Kafka library (SC-007).
- **Contract:** `src/bus.contract.test.ts` (double) and the integration run of the same suite (real client) —
  both sides of the contract run the same checks (constitution V).
- **Integration** (`bun run test:integration`, `core` profile): conformance against Redpanda; S3 outage;
  S5 exit probe; S7 partitioner; SC-002 durability across a broker pause. Each test creates topics named
  `test.r02.<uuid>` with the client's admin API and deletes them in `afterAll`; the outage test always
  unpauses in `finally`.
- **Manual, recorded:** S4 latency, S6 soak, S8 compile, via `packages/events/scripts/kafka-bench.ts`.
- No golden fixtures: no VAST or OpenRTB output changes.

## R12. What later entries get

- R0.6: wraps `Producer`/`Consumer` with typed topics; moves `TOPICS` into `packages/events`; picks encoding.
- R0.7: header propagation helpers operate on a `Record<string, string>` carrier, matching `Headers`, so
  `packages/obs` needs no import of `packages/events`.
- R1.7: `createKafkaProducer`, `isReady()` for `/readyz`, per-send `timeoutMs` from the deadline,
  `DeliveryError` → 503.
- R1.8: `createKafkaConsumer`, `onAssigned`/`onRevoked` for per-partition dedupe windows,
  `ConsumerHandlerError` semantics; DLQ routing in its handler.
