# Feature Specification: Kafka client under Bun

**Feature Branch**: `002-kafka-client-under-bun`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.2: Kafka client under Bun. Prove produce/consume with `acks=all` against Redpanda from Bun, and pick the client. In: `@confluentinc/kafka-javascript` spike, Pandaproxy fallback, producer/consumer wrapper in `packages/events` (`InMemoryBus` moves to its `testing` export), an ADR if Pandaproxy wins. Deferred: topics (`beacons.raw` R1.7, `beacons.clean` and `dlq.*` R1.8, `auctions` R3.3)"

## Context

Every billable fact in open-sirius travels through Kafka (Redpanda locally): `tracker` replies 204 only
after the broker has acknowledged a beacon with `acks=all`, and `stream-workers` consume those beacons
to dedupe and count them (ARCHITECTURE.md [Events](../../ARCHITECTURE.md#3-events),
[ADR 0006](../../docs/adr/0006-event-keying-and-dedupe.md)). KafkaJS is effectively unmaintained, and
whether a maintained client works under Bun is listed as an open risk in
[docs/capabilities.md](../../docs/capabilities.md#open-risks). Today `packages/events` has only a
`Producer` interface and an in-process `InMemoryBus` stand-in, exported from the package's main entry
and marked `MOCK(R0.2)`.

This entry settles the risk with evidence, picks the client, and gives later entries (R0.6, R1.7, R1.8,
R3.3, R4.4, R5.4) one producer/consumer wrapper to build on. It creates no topic used by the product,
wires no app, and changes no request path.

The people served are the contributors and coding agents who build the event pipeline, and the owner who
must be able to trust that an acknowledged beacon is durably stored.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The client choice is made on evidence (Priority: P1)

The owner wants to know, before any beacon depends on it, whether the native Kafka client works under
Bun well enough for the beacon path. A contributor runs a fixed set of pass/fail checks, written down
before the spike starts, against the local Redpanda: install, produce with `acks=all`, consume, broker
outage, latency, clean exit and a short soak. The results and the choice are recorded where later
entries will look, and the open risk is closed or re-stated.

**Why this priority**: Every later event entry depends on this decision; choosing on assumption is the
risk the roadmap entry exists to remove.

**Independent Test**: Run the spike checks against the `core` profile and read the recorded results;
each check shows pass or fail with its measured number, and the recorded choice follows the decision
rule.

**Acceptance Scenarios**:

1. **Given** the `core` profile is up and the spike checks are written down, **When** the contributor runs
   them against the native client, **Then** each check reports pass or fail with its measurement, and the
   results are recorded with the Bun version and client version used.
2. **Given** every required check passes for the native client, **When** the choice is recorded, **Then**
   the native client is chosen, the open-risk row in docs/capabilities.md is closed with the evidence, and
   the pending-decision row in the ADR index is removed.
3. **Given** a required check fails for the native client, **When** the contributor runs the same checks
   against the Redpanda HTTP proxy (Pandaproxy) and they pass, **Then** Pandaproxy is chosen and an ADR
   records the decision, the failed checks and the consequences.
4. **Given** both candidates fail a required check, **When** the spike ends, **Then** no client is chosen,
   the entry stays `in-progress`, and the results go to the owner as an open decision.

---

### User Story 2 - An acknowledged write is durable, and a failed write is never silent (Priority: P1)

A later entry (R1.7, `tracker`) hands one beacon to the producer wrapper and waits. The wrapper reports
success only after every in-sync replica has the record (`acks=all`); otherwise it reports a typed failure
within a bounded time, so `tracker` can reply 503 and the client retries. The record lands on the
partition chosen by its key the same way every producer chooses it, and its headers arrive unchanged.

**Why this priority**: This is the guarantee billing rests on (constitution II, ADR 0006): a 204 that was
not durable loses money; a write that hangs breaks the 30 ms beacon budget.

**Independent Test**: Against Redpanda, send records to a test topic and see each send resolve with its
partition and offset; make the broker stop responding and see sends fail within the configured time with a "unavailable"
or "timeout" failure; let it respond again and see sends succeed again without restarting the process.

**Acceptance Scenarios**:

1. **Given** a connected producer and a reachable broker, **When** a record with a key, a value and headers
   is sent, **Then** the send resolves only after a full-replica acknowledgment and returns the record's
   partition and offset.
2. **Given** the broker is unreachable or not responding, **When** a record is sent with a time limit, **Then** the send rejects
   within that time limit plus a small margin with a failure marked retriable, and the process neither
   crashes nor hangs.
3. **Given** the broker was unreachable and becomes reachable again, **When** the next record is sent, **Then** it
   succeeds without recreating the producer.
4. **Given** a record with an empty key, or a value larger than the broker accepts, **When** it is sent,
   **Then** the send rejects with a failure marked not retriable and nothing is written.
5. **Given** the same key is sent many times to a multi-partition topic, **When** the records are read back,
   **Then** all of them are on one partition, and that partition is the one the Kafka Java client's
   default partitioner would choose for that key.
6. **Given** the producer has not yet connected, or has been closed, **When** its readiness is read,
   **Then** it reports not ready.

---

### User Story 3 - A consumer reads every record at least once, in order per partition (Priority: P1)

A later entry (R1.8, `stream-workers`) subscribes a consumer group to a topic and processes each record
with a handler. Records from one partition arrive in offset order; a record's progress is saved only after
its handler succeeds, so a crash or restart replays unfinished records instead of skipping them. The
handler learns when it gains or loses a partition, so per-partition memory (the dedupe window) can be
created and dropped.

**Why this priority**: Layer 1 dedupe and every counter downstream depend on at-least-once, per-partition
ordered delivery (ADR 0006).

**Independent Test**: Produce N keyed records to a test topic, consume them with a group, stop the consumer
after it has handled some, start it again and see the rest (and possibly the last few again), never fewer
than N in total, in offset order per partition.

**Acceptance Scenarios**:

1. **Given** N records on a test topic, **When** a new consumer group reads it from the earliest offset,
   **Then** the handler receives all N, each with topic, partition, offset, key, value, headers and
   timestamp, in offset order within each partition.
2. **Given** a consumer that handled some records and was stopped cleanly, **When** a consumer in the same
   group starts again, **Then** it resumes after the last handled record and does not redeliver records
   whose handler had already succeeded.
3. **Given** a handler that fails on a record, **When** the failure happens, **Then** that record's progress
   is not saved, the consumer stops and reports the failure to its caller, and a restarted consumer receives
   that record again.
4. **Given** partitions are assigned to or taken from a consumer, **When** that happens, **Then** the
   caller is told which partitions were assigned or revoked, before records from a newly assigned partition
   reach the handler and after the last record from a revoked partition was handled.
5. **Given** the broker is unreachable while a consumer runs, **When** it comes back, **Then** the consumer
   continues from its saved progress without being recreated.

---

### User Story 4 - Tests and production use one interface; the double stays out of production (Priority: P2)

A contributor writing a unit test for `tracker` or `stream-workers` uses the in-memory bus from the
package's `testing` entry point; production code imports the real wrapper from the package's Kafka entry
point and can't import the double from the main entry. One shared set of behavior checks runs against the
in-memory bus in unit tests and against the real client in integration tests, so the double can't drift
from the real thing.

**Why this priority**: Constitution VII requires the move; the shared checks are the contract test
constitution V requires. It is P2 because the producer and consumer work without it.

**Independent Test**: Run the unit tests with no containers and see the shared checks pass against the
in-memory bus; run the integration tests and see the same checks pass against the chosen client; search the
main entry point and find no in-memory bus.

**Acceptance Scenarios**:

1. **Given** the package after this entry, **When** its main entry point is imported, **Then** it exposes no
   in-memory bus and loads no Kafka client library.
2. **Given** no containers are running, **When** the unit tests run, **Then** the shared behavior checks pass
   against the in-memory bus.
3. **Given** the `core` profile is up, **When** the integration tests run, **Then** the same shared checks
   pass against the chosen client, each test using its own uniquely named topic and deleting it afterwards.
4. **Given** the repository after this entry, **When** it is searched for `MOCK(R0.2`, **Then** nothing is
   found.

---

### Edge Cases

- **Broker down at startup:** connecting fails within its time limit with a clear error naming the broker
  addresses (no credentials); readiness stays false; the caller decides whether to retry or exit.
- **Broker down mid-run (producer):** sends reject within their time limit with a retriable failure. A send
  that timed out on the caller's side may still be delivered later by the client's own retries; this
  duplicate is expected and is absorbed by dedupe on `(event_id, beacon_type)` (ADR 0006). The wrapper
  never reports success for a record that was not acknowledged.
- **Broker slow:** the same time limit applies; slowness looks like a timeout to the caller, which for
  `tracker` means 503 (failure policy row "Kafka (from tracker)").
- **Broker down mid-run (consumer):** the consumer keeps trying to reconnect, handles nothing meanwhile,
  and resumes from saved progress; lag grows and reports and pacing lag; nothing is lost while the broker
  retains the records.
- **Leader change or broker restart during a send:** the client retries internally within the time limit;
  idempotent production prevents those internal retries from writing duplicates.
- **Handler throws:** the consumer stops and reports the error; that record is redelivered on restart.
  Routing bad records to `dlq.*` is R1.8's decision, made in its handler.
- **Rebalance while a handler runs:** progress for a revoked partition is saved only for records whose
  handlers finished; the next owner may receive the in-flight record again.
- **Topic does not exist:** sends to and subscriptions on an unknown topic fail with a clear error (a send
  may report it as `rejected` or, if the client can't tell within the time limit, `timeout`) rather than
  silently creating it; creating product topics belongs to the entries that define them.
- **Close with records in flight:** closing waits up to its time limit for outstanding acknowledgments,
  then rejects whatever remains as not delivered; the process then exits on its own.
- **Native library missing for the platform:** install fails loudly (or falls back to a source build that
  needs a compiler, which CI does not have); the clean-install check from R0.1 turns red.
- **Value is not valid UTF-8 / binary payload:** values and keys pass through as bytes; the wrapper does
  not interpret payloads (encoding is R0.6's).
- **Header values:** header names and values are text; a header that arrives as non-text from another
  producer is surfaced as text decoded as UTF-8, never dropped silently.
- **Two producers of one topic** (`tracker` and `log-ingest` for `beacons.raw`, constitution III): both use
  this wrapper, so a key always maps to the same partition whichever service wrote it.

## Requirements *(mandatory)*

### Functional Requirements

**Spike and decision**

- **FR-001**: The spike MUST evaluate `@confluentinc/kafka-javascript` first, under the Bun version pinned by
  R0.1, against the `core` profile's Redpanda, using checks and thresholds fixed before the spike runs
  (plan: research.md R2).
- **FR-002**: The required checks MUST cover: clean install with the isolated linker and no compiler
  toolchain; the shared producer/consumer behavior checks (FR-019); broker outage and recovery; produce
  acknowledgment latency under a concurrent burst; clean process exit after close; a soak run without
  crash or unbounded memory growth; and key-to-partition agreement with the reference partitioner (FR-011).
- **FR-003**: If any required check fails for the native client, the same checks MUST be run against
  Pandaproxy; if Pandaproxy passes, it is chosen and an ADR MUST record the decision, the evidence and the
  consequences.
- **FR-004**: The results (each check, its measurement, pass or fail, and the Bun, client and Redpanda
  versions) MUST be recorded with the feature, and docs/capabilities.md's Kafka open-risk row and the ADR
  index's pending-decision row MUST be updated to match the outcome.
- **FR-005**: If both candidates fail, the entry MUST NOT pick a third client on its own; it stops and
  reports to the owner.

**Producer**

- **FR-006**: The producer MUST report success for a record only after a full in-sync-replica
  acknowledgment (`acks=all`), and MUST return the record's partition and offset.
- **FR-007**: The producer MUST produce idempotently, so the client's internal retries can't write a record
  twice. (If Pandaproxy is chosen, which can't, the ADR MUST say so and state that dedupe covers it.)
- **FR-008**: Every send MUST settle within a time limit (a producer default, overridable per send); on
  expiry it rejects with a failure marked retriable and reason `timeout`.
- **FR-009**: Failures MUST be typed with a reason (`timeout`, `unavailable`, `rejected`, `closed`) and a
  retriable flag, and MUST NOT include record keys, values or header values in their message.
- **FR-010**: Keys MUST be non-empty; a record with an empty key is rejected (not retriable) before anything
  is sent, because every topic in the Kafka topics table is keyed.
- **FR-011**: The partition for a key MUST be the one the Kafka Java client's default partitioner (murmur2)
  chooses, so every producer of a topic, in this repository or a future port to another language, sends a
  key to the same partition.
- **FR-012**: Each record MAY carry text headers; they MUST arrive at consumers unchanged.
- **FR-013**: The producer MUST expose readiness: not ready before it has connected and after it is closed.
  Connecting MUST have a time limit.
- **FR-014**: Closing MUST wait up to a time limit for outstanding acknowledgments, reject any still
  outstanding with reason `closed`, and leave no background work that keeps the process alive.

**Consumer**

- **FR-015**: A consumer MUST join a named consumer group, subscribe to given topics, and deliver each
  record to the caller's handler with its topic, partition, offset, key, value, headers and timestamp.
- **FR-016**: Within one partition, records MUST reach the handler in offset order, one at a time.
- **FR-017**: A record's progress MUST be saved only after its handler succeeds (at-least-once). A handler
  failure MUST stop the consumer, report the error to the caller, and leave that record to be redelivered.
- **FR-018**: The consumer MUST tell the caller which partitions are assigned and revoked, in the order
  given in User Story 3, scenario 4. Stopping MUST save progress for handled records and leave no
  background work that keeps the process alive.

**Shared interface, test double and contract test**

- **FR-019**: The producer and consumer interfaces MUST be defined once in `packages/events` and drafted in
  this feature's `contracts/` first; a shared conformance suite of behavior checks for those interfaces
  MUST live in `packages/events` and run against both the in-memory bus (unit) and the chosen client
  (integration).
- **FR-020**: `InMemoryBus` MUST move to the package's `testing` entry point, implement the same interfaces,
  and pass the conformance suite; the main entry point MUST NOT export it.
- **FR-021**: The Kafka client MUST be reachable only through its own entry point of `packages/events`, so
  importing the token and dedupe helpers does not load the client library.
- **FR-022**: Integration tests MUST create uniquely named topics for themselves and delete them afterwards,
  and MUST NOT rely on broker-side topic auto-creation.
- **FR-023**: Every `MOCK(R0.2` marker MUST be removed.

**Scope guards**

- **FR-024**: This entry MUST NOT create or name product topics, choose payload encodings or schema-registry
  framing, define DLQ rules, or wire any app; those belong to R0.6, R1.7, R1.8 and R3.3.
- **FR-025**: The wrapper MUST take broker addresses and client identity from its caller; the existing
  `KAFKA_BROKERS` variable (and `PANDAPROXY_URL` if Pandaproxy wins) names the setting apps will read.

**Documentation**

- **FR-026**: The `packages/events` agent notes, TSDoc header and package description; docs/testing.md
  (the double's new location); docs/development.md and `.env.example` (who reads the Kafka variables);
  ARCHITECTURE.md (the client, the delivery guarantees and the consumer failure behavior); and
  docs/capabilities.md MUST describe the result as it now exists.

### Key Entities

- **Produce record**: topic, non-empty key, value (bytes), optional text headers. Its outcome is either
  "acknowledged at partition P, offset O" or a typed failure.
- **Consumed message**: topic, partition, offset, key, value, headers, broker timestamp.
- **Producer**: connects, reports readiness, sends with a time limit, closes.
- **Consumer**: belongs to a group, subscribes to topics, hands messages to one handler, reports partition
  assignment and revocation, stops.
- **Delivery failure**: reason (`timeout`, `unavailable`, `rejected`, `closed`) and whether retrying can help.
- **Spike check**: name, what it measures, threshold, measurement, pass or fail.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every spike check has a recorded result and measurement, and the recorded choice follows the
  decision rule (FR-001 to FR-005).
- **SC-002**: Against the local Redpanda, 100% of records whose send succeeded are read back by a consumer
  group (none lost), across a run that includes a broker outage.
- **SC-003**: With the broker unreachable or not responding, 100% of sends settle as failures within their time limit plus 1 s, and
  the producer recovers on the first send after the broker returns, with no process restart.
- **SC-004**: The acknowledgment wait for a single record under a burst of 50 concurrent senders stays within
  10 ms at the 99th percentile on a developer machine (a third of the 30 ms beacon budget), so the
  wrapper leaves room for `tracker`'s own work.
- **SC-005**: For 1,000 distinct keys sent to a 12-partition topic, 100% land on the partition the Java
  client's partitioner would choose.
- **SC-006**: After a clean stop and restart, a consumer group redelivers 0 records whose handler had
  succeeded; after a handler failure it redelivers the failed record.
- **SC-007**: The unit tests pass with no containers running and never load the Kafka client library; the
  same conformance checks pass against the in-memory bus and against the chosen client.
- **SC-008**: The success criteria above pass against the `core` Compose profile (constitution VII), and a
  process that used the wrapper exits on its own within 5 s of closing it.

## Assumptions

- **R0.1 is in place.** `bun run test:integration`, the `*.integration.test.ts` split, the pinned Bun version,
  the pinned Redpanda image with a healthcheck, `bun run infra:up --wait`, and the CI clean-install and
  integration checks all come from R0.1 (specs/001-test-and-ci-harness). This entry adds tests to them and
  changes none of them.
- **Order of candidates.** The roadmap entry fixes it: the native client first, Pandaproxy only as the
  fallback. Other clients (for example pure-TypeScript ones) are not evaluated by this entry.
- **ADR only if Pandaproxy wins,** as the roadmap entry and the ADR index's pending-decision row say. If the
  native client wins, the evidence goes to research.md's spike results, docs/capabilities.md and
  ARCHITECTURE.md, and the pending-decision row is removed.
- **Payloads are bytes.** The wrapper moves bytes and text headers. Encoding, Zod schemas and any
  schema-registry framing are R0.6's (contract home `packages/schema` for payloads); topic names and keys
  move to `packages/events` in R0.6. Until then nothing in the product produces.
- **Headers are text** (string to string). That is enough for the W3C trace context that R0.7's Kafka header
  propagation helpers carry (ARCHITECTURE.md [Observability](../../ARCHITECTURE.md#observability)), and for
  any later metadata.
- **Java-compatible partitioning.** ADR 0006 needs every beacon of one decision on one partition; with two
  producers of `beacons.raw` and services that may be ported to Go, Rust or Java (ARCHITECTURE.md
  Principles), the murmur2 partitioner of the Java client is the only choice that every client offers.
- **Handler failure stops the consumer.** Retrying a record forever would block its partition invisibly;
  skipping it would lose a beacon. Stopping is fail-fast and visible; R1.8 decides retry and DLQ policy in
  its handler.
- **Latency is proved locally here, in production later.** SC-004 is measured on a developer machine
  against the single-node dev Redpanda (which relaxes disk syncs), so it is a necessary, not sufficient,
  check. R1.7 proves `tracker`'s 30 ms p99 with R0.7's histograms; R2.7 re-measures under load.
- **No product topics, no state rows.** Test topics are created and deleted by each test; they are not state
  for the State and Kafka topics tables. No producer of a product topic is added, so no table row is added.
- **Topic creation stays explicit.** The dev Redpanda allows auto-creation; the wrapper and its tests don't
  rely on it. Turning broker auto-creation off is left to the entry that first provisions product topics.
- **No security on the local broker.** The `core` Redpanda has no TLS or SASL; the wrapper passes client
  security settings through but this entry tests none. Production broker security is Later.
- **Compiled binaries.** Each app's build makes one binary with `bun build --compile`. Whether a native
  addon embeds in that binary is measured by the spike as an informational check, not a pass/fail one (see
  Open decisions).

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| Record the client choice in an ADR even if the native client wins? | No: the roadmap asks for an ADR only if Pandaproxy wins; the evidence goes to research.md, docs/capabilities.md and ARCHITECTURE.md | An extra ADR (next free number) with the spike results; one more index row |
| If the native client works but can't be embedded in a `bun build --compile` binary, does that fail it? | No: it doesn't fail the spike. Apps that use Kafka ship the native library next to their binary, recorded as an open risk in docs/capabilities.md | Treating it as a failure moves the choice to Pandaproxy (with its ADR), or changes the build approach for Kafka apps |
| If both candidates fail, which client is tried next? | None: the entry stops and the owner decides | A third candidate (for example a maintained pure-TypeScript client) is added to the spike with the same checks |
| Should a handler failure stop the consumer, or retry the record a few times first? | Stop at once and report; R1.8 decides retries and DLQ routing inside its handler | A bounded retry with backoff in the wrapper; the conformance suite gains a retry check |
| Latency threshold for the spike | 10 ms p99 for the acknowledgment under 50 concurrent senders, on a developer machine | A tighter threshold could fail the native client on slower machines; a looser one leaves `tracker` less of its 30 ms |
