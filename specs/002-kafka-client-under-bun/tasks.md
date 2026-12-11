---

description: "Task list for R0.2 Kafka client under Bun"
---

# Tasks: Kafka client under Bun

**Input**: Design documents from `/specs/002-kafka-client-under-bun/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/events-bus.md](contracts/events-bus.md),
[quickstart.md](quickstart.md)

**Tests**: Required. The spike's evidence is the deliverable (FR-001 to FR-005), and docs/testing.md asks
for unit, contract and integration tests for a change that talks to Kafka. Write each test before or with
the code it checks and see it fail first where possible. No golden fixtures: no VAST or OpenRTB output
changes.

**Organization**: by user story (spec.md). US2 (producer) and US3 (consumer) come before US1 (the decision)
because the spike runs its checks on them. All paths are from the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 from spec.md

## Phase 1: Setup

- [ ] T001 Confirm R0.1 is done (ROADMAP.md status `done`): root `bunfig.toml` excludes `**/*.integration.test.ts`,
  `bun run test:integration` exists, the Bun version is pinned in the root `package.json`, `redpanda` in
  `infra/compose/docker-compose.yml` has a pinned tag and a healthcheck, and `bun run infra:up` waits until
  healthy (specs/001-test-and-ci-harness/contracts/test-commands-and-ci.md); stop and report if not
- [ ] T002 Run `grep -rnE "MOCK\([^)]*R0\.2[,)]" apps packages scripts infra docs` and record the result in the PR
  description (expected today: one marker, on `InMemoryBus` in `packages/events/src/index.ts`, removed by T009);
  add a task before T040 for any other hit
- [ ] T003 In ROADMAP.md set R0.2 **Status** to `in-progress` and **Spec** to `specs/002-kafka-client-under-bun/`,
  then run `bun run roadmap:graph`
- [ ] T004 Add `@confluentinc/kafka-javascript` (latest 1.x; exact version recorded in T025) to `dependencies` in
  `packages/events/package.json`, and `"trustedDependencies": ["@confluentinc/kafka-javascript"]` to the root
  `package.json` (research.md R1, R6); add `"exports"` entries `"./kafka": "./src/kafka/index.ts"` and
  `"./testing": "./src/testing/index.ts"`; run `bun install` and check the log shows a prebuilt binary, not a
  source build (S1, first look)

**Checkpoint**: `bun install --frozen-lockfile`, `bun run typecheck` and `bun test` pass.

## Phase 2: Foundational — the contract in its home (blocks every story)

- [ ] T005 [P] Write `packages/events/src/bus.test.ts`: `partitionForKey` against the murmur2 test vectors in
  Apache Kafka's `UtilsTest` (cite the source in a comment), non-negative results, stability, and `TypeError` for
  `partitions` < 1 or not an integer; `DeliveryError.retriable` is true exactly for `timeout` and `unavailable`;
  neither error's `message` contains a key, value or header value passed to it (FR-009, FR-011;
  data-model.md Delivery error.reason, Delivery error.retriable)
- [ ] T006 [P] Write `packages/events/src/entrypoints.test.ts`: read `src/index.ts`, `src/bus.ts` and every file
  under `src/testing/` with `Bun.file` and fail if any imports `@confluentinc/kafka-javascript` or `./kafka`
  (FR-021, SC-007)
- [ ] T007 Write `packages/events/src/testing/conformance.ts`: `BusUnderTest` and
  `describeBusConformance(name, setup)` registering `bun:test` cases C1–C10 exactly as listed in
  contracts/events-bus.md "Conformance checks"; each case creates its own topics through `setup()` and deletes
  them in `afterEach`; time limits per case well under R0.1's integration timeout
- [ ] T008 Move the agreed contract from contracts/events-bus.md "Main entry" into `packages/events/src/bus.ts`:
  `Headers`, `ProduceRecord`, `ProduceAck`, `SendOptions`, `Producer`, `TopicPartition`, `ConsumedMessage`,
  `ConsumerHandlers`, `Consumer`, `DeliveryFailureReason`, `DeliveryError`, `ConsumerHandlerError`,
  `partitionForKey` (field rules: data-model.md Produce record.topic, Produce record.key, Produce record.value,
  Produce record.headers; Consumed message.key, Consumed message.value, Consumed message.headers; Delivery
  error.reason, Delivery error.retriable); re-export from `packages/events/src/index.ts`; delete `Envelope<T>` and the old
  `Producer.send<T>(topic, key, value)`; make T005 pass. Replace the draft's code blocks with a link to
  `packages/events/src/bus.ts` in contracts/events-bus.md
- [ ] T009 Move `InMemoryBus` to `packages/events/src/testing/in-memory-bus.ts` and drop its `MOCK(R0.2)` marker:
  it implements the contract with explicit `createTopic`/`deleteTopic`, `partitions` placed by `partitionForKey`,
  per-group stored offsets, `onAssigned`/`onRevoked` on `run()`/`stop()`, the same empty-key and value-size
  rejections (data-model.md Produce record.key, Produce record.value), and `records(topic)` (contracts
  "Testing entry"; data-model.md "Producer lifecycle", "Consumer lifecycle"). Nothing beyond what C1–C10 need.
  Create `packages/events/src/testing/index.ts` exporting `InMemoryBus`, `InMemoryBusOptions`, `BusUnderTest`,
  `describeBusConformance`. Remove `InMemoryBus` from `src/index.ts` and its test from `src/index.test.ts`
- [ ] T010 Write `packages/events/src/bus.contract.test.ts`: `describeBusConformance("InMemoryBus", ...)` over a
  fresh `InMemoryBus({ partitions: 6 })` per case; make C1–C10 pass

**Checkpoint**: with Docker stopped, `bun test` passes, including C1–C10 on the double, T005 and T006.

## Phase 3: User Story 2 — durable, acknowledged writes (P1)

**Goal**: `createKafkaProducer` reports success only after `acks=all`, fails typed and bounded otherwise.

**Independent Test**: quickstart.md step 3, producer cases (C1–C6, S3 producer side, S7).

- [ ] T011 [P] [US2] Write `packages/events/src/kafka/config.test.ts` (producer part): option validation
  (`brokers` non-empty, `clientId` non-empty, `sendTimeoutMs`/`connectTimeoutMs`/`closeTimeoutMs` > 0,
  `lingerMs` 0–50) with `TypeError` naming the option; defaults 5,000 / 10,000 / 5,000 / 1; the built client
  config has `acks=-1`, `enable.idempotence=true`, `partitioner=murmur2_random`, `message.timeout.ms =
  sendTimeoutMs`, `allow.auto.create.topics=false` and no caller option can override them; `parseBrokers` accepts
  `a:1,b:2` with spaces and rejects an entry without a valid port (research.md R3; contracts "Kafka entry")
- [ ] T012 [P] [US2] Write `packages/events/src/kafka/errors.test.ts`: mapping of client error codes to
  `DeliveryError` reasons — message timeout and request timeout → `timeout`; transport, all-brokers-down,
  leader-not-available → `unavailable`; message-too-large, unknown-topic-or-partition, authorization, invalid
  record → `rejected`; destroyed/closed handle → `closed`; anything unknown → `unavailable` (retriable, logged
  code only) (data-model.md Delivery error.reason, Delivery error.retriable)
- [ ] T013 [US2] Implement `packages/events/src/kafka/config.ts` (pure: validation, defaults, producer config
  builder) and `packages/events/src/kafka/errors.ts` (pure mapping); make T011 and T012 pass
- [ ] T014 [US2] Implement `createKafkaProducer` and `parseBrokers` in `packages/events/src/kafka/index.ts` with the
  promise API (research.md R1, R3): `connect()` with its limit and idempotence; `isReady()`; `send()` validating the
  key first (C3; data-model.md Produce record.key), racing the delivery report against `timeoutMs ?? sendTimeoutMs`, returning `{ topic, partition,
  offset }`; `close()` flushing up to `closeTimeoutMs`, rejecting the rest `closed`, disconnecting. Verify in this
  task the "verify in spike" points of research.md R3 and note the answers for T024
- [ ] T015 [US2] Write `packages/events/src/kafka/test-topics.ts` (not exported): `createTestTopic(partitions)`
  creating `test.r02.<uuid>` with replication factor 1 through the client's admin API and waiting until its
  metadata shows every partition; `deleteTestTopic(name)`; brokers from `KAFKA_BROKERS` via `parseBrokers`
- [ ] T016 [US2] In `packages/events/src/kafka/kafka.integration.test.ts`, add S7: 1,000 distinct keys to a
  12-partition topic, every ack's partition equals `partitionForKey(key, 12)` (SC-005); delete the topic in
  `afterAll`
- [ ] T017 [US2] Write `packages/events/src/kafka/kafka-outage.integration.test.ts` (producer side, S3): a producer on
  an unreachable address rejects `connect()` with `unavailable` within its limit + 1 s; with a connected producer,
  `docker compose -f infra/compose/docker-compose.yml pause redpanda` (through `` Bun.$ ``), sends with
  `timeoutMs: 2_000` settle as retriable `DeliveryError` within 3 s and the process doesn't crash; after `unpause`
  the next send on the same producer succeeds (SC-003); a send outstanding while paused is rejected `closed` by
  `close()` with `closeTimeoutMs: 1_000`, and `close()` returns within 2 s (FR-014). Always `unpause` in
  `finally`; run its cases serially

**Checkpoint**: producer cases pass against `core`; `bun test` still needs no Docker.

## Phase 4: User Story 3 — at-least-once consumption in partition order (P1)

**Goal**: `createKafkaConsumer` delivers in order per partition, stores progress after success only, stops on
handler failure and reports assignment and revocation.

**Independent Test**: quickstart.md step 3, consumer cases (C7–C10, SC-002, S5).

- [ ] T018 [P] [US3] Extend `packages/events/src/kafka/config.test.ts` (consumer part): `groupId` and `topics`
  non-empty; the built config has `enable.auto.offset.store=false`, `enable.auto.commit=true`,
  `auto.offset.reset` = `earliest` when `fromBeginning` else `latest`, `allow.auto.create.topics=false`, and
  callers can't override them (research.md R4)
- [ ] T019 [US3] Implement `createKafkaConsumer` in `packages/events/src/kafka/index.ts` (research.md R4): `run()`
  connects within its limit, subscribes, delivers one message at a time per partition, stores `offset + 1` after
  `onMessage` resolves; on a handler error stores nothing, stops and rejects `ConsumerHandlerError`; calls
  `onAssigned`/`onRevoked` in the order of contracts "Consumer" (rebalance callback; use the callback API for the
  consumer if the promise API can't, and say so in research.md R4); `stop()` finishes the in-flight message,
  commits, leaves the group, disconnects; `isReady()`; map fields per data-model.md Consumed message.key (null → `""`), Consumed message.value
  (null → empty) and Consumed message.headers (UTF-8 text); extend `config.ts` for T018
- [ ] T020 [US3] In `packages/events/src/kafka/kafka.integration.test.ts`, run
  `describeBusConformance("Kafka (Redpanda)", ...)` with `BusUnderTest` built from `createKafkaProducer`,
  `createKafkaConsumer` (unique `groupId` per case, `clientId` `test-r02`) and T015's helpers; make C1–C10 pass.
  Add a Kafka-only rebalance case (US3-4): on a 6-partition topic, a second consumer joins the group; the first
  gets `onRevoked` for the moved partitions after their last handled message, the second gets `onAssigned` before
  its first message, and no record is lost across the move
- [ ] T021 [US3] In `packages/events/src/kafka/kafka-outage.integration.test.ts`, add the consumer side and SC-002: a
  producer and a consumer group run while `redpanda` is paused for 5 s and unpaused; every record whose send
  succeeded (before and after the pause) is received at least once, and the consumer resumed without being
  recreated (US3-5)
- [ ] T022 [US3] Write `packages/events/src/kafka/exit-probe.ts` (not exported: connect a producer and a consumer,
  send and receive one record on a topic passed as an argument, `close()`/`stop()`, print the elapsed time) and, in
  `kafka-outage.integration.test.ts`, S5: `Bun.spawn` it and assert exit code 0 within 5 s of its "closed" line
  (SC-008)

**Checkpoint**: `bun run test:integration` passes with C1–C10, S3, S5, S7 and SC-002 on Redpanda.

## Phase 5: User Story 1 — the client choice on evidence (P1)

**Goal**: every spike check recorded; the choice follows the decision rule.

**Independent Test**: research.md R2 "Spike results" has a row per check with its measurement, and "Choice"
matches the rule.

- [ ] T023 [US1] Write `packages/events/scripts/kafka-bench.ts` with modes `latency` (default 20,000 records of
  512 bytes, 50 concurrent senders, 12-partition test topic; prints p50, p99, p999 of send-to-ack) and `soak`
  (5 min, 1,000 records/s produced and consumed in one process; prints RSS each minute, records acknowledged and
  received, lost count); `--records N` override; creates and deletes its own `test.r02.*` topic; brokers from
  `KAFKA_BROKERS`
- [ ] T024 [US1] Run S1 (local clean install on macOS arm64; R0.1's `clean-install` CI check on Linux x64), S2
  (T020), S3 (T017, T021), S5 (T022) and S7 (T016); fill their rows of research.md R2 "Spike results" with the
  measurement and pass/fail, plus the T014 and T019 "verify in spike" answers in research.md R3 and R4
- [ ] T025 [US1] Run S4 (`kafka-bench.ts latency`, idle machine), S6 (`kafka-bench.ts soak`) and S8 (`bun build
  --compile` of `kafka-bench.ts` into `packages/events/dist/`, then `latency --records 1000`); fill their rows with
  measurements and the exact Bun, `@confluentinc/kafka-javascript` and Redpanda versions (quickstart.md step 4)
- [ ] T026 [US1] Apply the decision rule of research.md R2 and write "Choice" there. If every required check
  passed: the native client is chosen, skip Phase 6. If any failed: do Phase 6. If S8 shows the addon can't be
  embedded, record it for T037 (spec.md Open decisions, default: not a failure)

## Phase 6: User Story 1 — Pandaproxy fallback (only if T026 records a required failure)

- [ ] T027 [US1] Replace the internals of `packages/events/src/kafka/index.ts`, `config.ts` and `errors.ts` with the
  Pandaproxy adapter of research.md R7 behind the same exports (`createKafkaProducer`, `createKafkaConsumer`,
  `parseBrokers`; options gain `pandaproxyUrl`, read by apps from `PANDAPROXY_URL`); remove
  `@confluentinc/kafka-javascript` from `packages/events/package.json` and `trustedDependencies`; update T011,
  T012 and T018 for the HTTP mapping; T015 creates topics through Pandaproxy's admin or `rpk` via `` Bun.$ ``
- [ ] T028 [US1] Re-run S2–S7 against Pandaproxy (T016, T017, T020–T022, T023 benches) and record them in research.md
  R2 as a second candidate block; check Pandaproxy's produce ack level is `-1` and its header support (research.md
  R7). If a required check fails again: stop, leave R0.2 `in-progress`, and report both result blocks to the owner
  (FR-005); do not continue with T029
- [ ] T029 [US1] Write `docs/adr/NNNN-kafka-over-pandaproxy.md` (next free number, docs/adr/template.md, Roadmap
  R0.2, R1.7, R1.8): context, the failed native checks, decision, alternatives, consequences (no idempotent
  producer, Pandaproxy on the beacon path, header support); add it to the index in docs/adr/README.md

## Phase 7: User Story 4 — one interface, the double out of production (P2)

**Goal**: production code can only reach the real client; tests use the double; both pass one suite.

**Independent Test**: quickstart.md steps 2 and 5.

- [ ] T030 [US4] Verify US4: `bun test` with Docker stopped passes C1–C10 on `InMemoryBus` and T006; the
  integration run passes C1–C10 on the chosen client; `grep -rn "InMemoryBus\|events/testing" apps packages
  --include=*.ts` finds only `packages/events/src/testing/`, `packages/events/src/*.test.ts` and other
  `*.test.ts` files (constitution VII)

## Phase 8: Polish and cross-cutting

- [ ] T031 [P] Update the TSDoc header of `packages/events/src/index.ts` (purpose, "Pure: no", contract home now
  including the bus contract and partitioning, entry points, Roadmap R0.2, R0.6, R1.7, R1.8; topic names still in
  `packages/schema` until R0.6) and the `description` in `packages/events/package.json` (no "target: Kafka
  wrapper (R0.2)")
- [ ] T032 [P] Update `packages/events/CLAUDE.md`: the three entry points and what each may import; the bus
  contract and conformance suite; `InMemoryBus` now in `testing` (drop "R0.2 moves it"); integration tests and the
  bench script; "Working on it" no longer lists R0.2 as future work
- [ ] T033 [P] Update docs/testing.md "Test doubles": `InMemoryBus` is in `@open-sirius/events/testing`; mention the
  bus conformance suite as the example of a contract test run against a double and a real client
- [ ] T034 [P] Update docs/development.md (Environment table: `KAFKA_BROKERS` read by the `packages/events`
  integration tests and bench from R0.2, by apps from R1.7; `PANDAPROXY_URL` only if Pandaproxy won, otherwise mark
  it unused) and the matching comments in `.env.example`
- [ ] T035 Update ARCHITECTURE.md: in [Failure policy](../../ARCHITECTURE.md#failure-policy) add the row "Kafka (to
  consumers: `stream-workers`, ClickHouse)" — consumers reconnect and resume from stored offsets; lag grows;
  reports and pacing lag; nothing lost within retention (research.md R9); in
  [Kafka topics](../../ARCHITECTURE.md#kafka-topics) add one line that every producer uses the Java-compatible
  murmur2 partitioner through `packages/events` (`partitionForKey`) with `acks=all` and idempotence; in
  [Bun notes](../../ARCHITECTURE.md#bun-notes) name the chosen client and its entry point
- [ ] T036 Check the [State and counters](../../ARCHITECTURE.md#state-and-counters) and
  [Kafka topics](../../ARCHITECTURE.md#kafka-topics) tables: R0.2 adds no state, product topic or producer, so no
  rows; say so in the PR description (constitution III)
- [ ] T037 Update docs/capabilities.md "Open risks": close the Kafka-client row with the evidence and a link to
  research.md R2 (or the ADR), and add a row "re-run S2–S6 after each Bun or client upgrade"; if T026 recorded an
  S8 embedding problem, add it as an open risk with its workaround
- [ ] T038 Update docs/adr/README.md: remove the "Kafka client under Bun" row from Pending decisions (both outcomes)
- [ ] T039 Re-read spec.md, contracts/events-bus.md and data-model.md against the code; if behavior changed during
  implementation, edit spec.md first and then the contract in `packages/events/src/bus.ts`
- [ ] T040 Run `grep -rnE "MOCK\([^)]*R0\.2[,)]" apps packages scripts infra docs` and confirm no output (FR-023)
- [ ] T041 Run the gates from the repository root: `bun run typecheck`, `bun test` (Docker stopped),
  `bun run infra:up && bun run test:integration`, `bun run roadmap:graph --check`; walk quickstart.md steps 1–5;
  confirm no `test.r02.*` topic is left (constitution VII: SC pass against `core`)
- [ ] T042 After `/speckit-converge` finds nothing left, set R0.2 **Status** to `done` in ROADMAP.md and run
  `bun run roadmap:graph`

## Dependencies and order

- Phase 1 → Phase 2 → Phase 3 (US2) → Phase 4 (US3) → Phase 5 (US1) → [Phase 6 only on a required failure] →
  Phase 7 (US4) → Phase 8.
- T008 (contract home) precedes every adapter task (constitution V). T007 precedes T010 and T020.
- T013 precedes T014; T014 and T015 precede T016, T017, T020; T019 precedes T020–T022; T023 precedes T025.
- T024 and T025 precede T026; T026 decides whether T027–T029 run. T029 only after T028 passes.
- T035–T038 depend on T026 (or T029) because their text depends on the choice.

## Parallel opportunities

- Phase 2: T005 and T006 in parallel, then T007 alongside T008.
- Phase 3: T011 and T012 in parallel; T015 alongside T013.
- Phase 4: T018 alongside T015–T017.
- Phase 8: T031–T034 in parallel.

## Implementation strategy

- **MVP:** Phases 1–3: the contract in its home, the double in `testing`, and an `acks=all` producer proved
  against Redpanda. That alone unblocks R1.7's design.
- **Then** Phase 4 (consumer, unblocks R1.8), Phase 5 (the recorded decision, closes the open risk), Phase 6 only if
  needed, Phases 7–8 (docs, markers, gates).
