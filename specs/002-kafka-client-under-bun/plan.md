# Implementation Plan: Kafka client under Bun

**Branch**: `002-kafka-client-under-bun` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-kafka-client-under-bun/spec.md`

## Summary

R0.2 (depends on R0.1) settles the Kafka-under-Bun open risk with a spike whose checks and thresholds are
fixed in advance ([research.md R2](research.md#r2-spike-checks-thresholds-and-decision-rule)), and gives
later entries one producer/consumer contract in `packages/events`
([contracts/events-bus.md](contracts/events-bus.md)). The contract is written first, with a shared
conformance suite that runs against `InMemoryBus` (moved to `@open-sirius/events/testing`) in unit tests.
The `@confluentinc/kafka-javascript` adapter (`@open-sirius/events/kafka`) is then built and run through
the same suite plus outage, exit, partitioner, latency and soak checks against the `core` Redpanda. If a
required check fails, a Pandaproxy adapter behind the same entry point is tried and an ADR records it. The
producer is idempotent with `acks=all` and the Java-compatible murmur2 partitioner; the consumer is
at-least-once, ordered per partition, stops on a handler failure, and reports assignment and revocation.
No product topics, no app wiring, no payload encoding.

## Technical Context

**Language/Version**: TypeScript on Bun, the version pinned by R0.1 (root `package.json` `packageManager`).

**Primary Dependencies**: `@confluentinc/kafka-javascript` (latest 1.x at implementation time; librdkafka
Node-API addon, KafkaJS-compatible promise API), declared in `packages/events/package.json` and listed in the
root `package.json` `trustedDependencies` (research.md R1, R6). Fallback only: none (Pandaproxy over
`fetch`, research.md R7). Existing: `@open-sirius/schema` (types).

**Storage**: N/A. No state added (data-model.md). Integration tests create and delete `test.r02.<uuid>`
topics on the `core` Redpanda.

**Testing**: `bun:test`. Unit: `partitionForKey` vectors, adapter config builder and error mapping, option
validation, import-isolation check, conformance suite on `InMemoryBus`. Contract: the same suite on both
implementations. Integration: conformance on Redpanda, outage, exit probe, partitioner, no-loss. Manual and
recorded: latency, soak, compiled binary (research.md R11).

**Target Platform**: macOS arm64 developer machines and Linux x64 (glibc) CI runners and servers.

**Project Type**: Bun monorepo library package (`packages/events`), adapter for an infrastructure client.

**Performance Goals**: send-to-ack p99 ≤ 10 ms under 50 concurrent senders locally (S4, SC-004); soak at
1,000 records/s for 5 min with bounded memory (S6).

**Constraints**:
- **Latency budget (Principle I):** no per-request code changes in this entry; **no change to the beacon
  budget** (p99 < 30 ms including the Kafka ack) or to any other budget. The wrapper's share of the beacon
  budget is measured in advance by S4 (≤ 10 ms p99); R1.7 proves the end-to-end p99 with R0.7's histograms
  (research.md R10).
- **Failure behavior of new dependencies (Principle VI):** Redpanda (producer and consumer sides), the native
  addon, the install-time binary download, and Pandaproxy if chosen; table in
  [research.md R9](research.md#r9-failure-behavior-of-new-dependencies-principle-vi). The producer side follows
  the existing failure-policy row "Kafka (from `tracker`)"; the consumer side has no row, so task T035 adds
  "Kafka (to consumers)" to ARCHITECTURE.md.
- Every send settles within its time limit (default 5,000 ms, per-send override); connect within 10,000 ms;
  close within 5,000 ms. A per-request circuit breaker is `tracker`'s (R1.7, `packages/deadline`).
- Errors never contain keys, values or header values (FR-009): payloads will carry listener data.
- The main and `testing` entry points must not load the native addon (FR-021).

**Scale/Scope**: one package (`packages/events`): ~6 source files, ~6 test files, one bench script; doc
updates in 7 files; possibly one ADR (fallback only).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: still passes.*

| Principle | Check | Result |
|---|---|---|
| I. Hot Path Stays Hot | No hot-path or per-request code changes. Budget statement: no change to the beacon or any other budget; the wrapper's ack wait is measured against a 10 ms share in advance (S4). The wrapper does only the Kafka write the beacon path is allowed, adds no Postgres, ClickHouse or LLM call, and buffers nothing that blocks a request | Pass |
| II. Impressions Are the Source of Truth | No spend, cap or billing code. The producer reports success only after `acks=all` (ADR 0006), keys are required, and the partitioner keeps every `event_id` on one partition for dedupe. No budget is enforced; none is claimed | Pass |
| III. One Writer per Piece of State | No state, product topic or producer of a product topic is added; test topics are per-test and deleted. No State or Kafka topics rows needed (T036 confirms) | Pass |
| IV. Pure Core, Thin Apps | No pure package or app changes. `packages/events` is already an impure package (crypto, clock); the Kafka library is isolated in its `./kafka` entry point. No new import edges between packages; no package imports an app. No VAST or OpenRTB output changes, so no golden fixtures | Pass |
| V. Contracts Before Code | The producer/consumer contract, `partitionForKey` and the conformance suite are drafted in [contracts/events-bus.md](contracts/events-bus.md) with home `packages/events`; Design It Twice in research.md R8; T008 moves it home before any adapter code. Both sides run the same contract test (C1–C10). Topic names, payloads and DLQ rules (R0.6, R1.8) are not redefined | Pass |
| VI. Stated Failure Behavior | Slow/down behavior for every new dependency in research.md R9 and spec.md Edge Cases; new failure-policy row for the consumer side (T035); every send and connect has a timeout | Pass |
| VII. Replace Mocks, Never Extend Them | The only marker, `MOCK(R0.2)` on `InMemoryBus` in `packages/events/src/index.ts`, is removed and the class moves to the `testing` export (T009, T040). No mock behavior is added to production code; `InMemoryBus` gains only what the conformance suite needs, inside the `testing` export. Done only when the SC pass against `core` (T041) | Pass |
| Technology Constraints | Bun runtime and test runner; no Express, Vite, `pg`, `ioredis`. Redpanda is an existing Compose service, so no new engine and no ADR is required unless Pandaproxy wins (roadmap entry). The isolated linker is kept; the one new dependency is declared by the one workspace that imports it | Pass |
| Development Workflow | Implements exactly R0.2, named first in the spec Input; integration tests use R0.1's `*.integration.test.ts` split; gates in T041 | Pass |

## Project Structure

### Documentation (this feature)

```text
specs/002-kafka-client-under-bun/
├── plan.md
├── research.md            # R2 "Spike results" filled in by the implementation run
├── data-model.md
├── quickstart.md
├── contracts/
│   └── events-bus.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
package.json                                   # + trustedDependencies: ["@confluentinc/kafka-javascript"]
packages/events/
├── package.json                               # exports ".", "./kafka", "./testing"; + client dependency; description
├── CLAUDE.md                                  # wrapper exists; entry points; tests
├── scripts/kafka-bench.ts                     # new: latency | soak modes (S4, S6, S8)
└── src/
    ├── index.ts                               # TSDoc header; token, dedupe; re-exports bus.ts; InMemoryBus removed
    ├── index.test.ts                          # InMemoryBus test removed (moved to the contract test)
    ├── bus.ts                                 # new: contract types, DeliveryError, ConsumerHandlerError, partitionForKey
    ├── bus.test.ts                            # new: partitionForKey vectors, error invariants
    ├── bus.contract.test.ts                   # new: describeBusConformance(InMemoryBus)
    ├── entrypoints.test.ts                    # new: main and testing entries don't import the Kafka library
    ├── testing/
    │   ├── index.ts                           # new: re-exports
    │   ├── in-memory-bus.ts                   # moved and adapted InMemoryBus
    │   └── conformance.ts                     # new: describeBusConformance, BusUnderTest (C1–C10)
    └── kafka/
        ├── index.ts                           # new: createKafkaProducer, createKafkaConsumer, parseBrokers
        ├── config.ts                          # new: pure option validation and librdkafka config builder
        ├── errors.ts                          # new: pure client-error → DeliveryError mapping
        ├── config.test.ts                     # new: unit
        ├── errors.test.ts                     # new: unit
        ├── test-topics.ts                     # new: admin helper for integration tests only (not exported)
        ├── exit-probe.ts                      # new: subprocess used by the S5 test (not exported)
        ├── kafka.integration.test.ts          # new: conformance on Redpanda, S7, SC-002
        └── kafka-outage.integration.test.ts   # new: S3, S5
docs/testing.md, docs/development.md, docs/capabilities.md, docs/adr/README.md, .env.example, ARCHITECTURE.md
docs/adr/NNNN-kafka-over-pandaproxy.md          # only if Pandaproxy wins
```

**Structure Decision**: all code stays in `packages/events`, the contract home for Kafka topics and keys
(constitution V). The native client sits behind the `./kafka` entry point, the double and the conformance
suite behind `./testing` (research.md R6). No app changes: wiring `tracker` is R1.7, `stream-workers` R1.8.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R12, including the fixed spike checks (R2), producer and consumer settings
  (R3, R4), the partitioning contract (R5), Design It Twice for the contract (R8), failure behavior (R9) and
  the latency statement (R10).
- [data-model.md](data-model.md): records, errors, lifecycles; no state.
- [contracts/events-bus.md](contracts/events-bus.md): the contract and conformance checks (home
  `packages/events`).
- [quickstart.md](quickstart.md): validation run for every story and success criterion.

## Build-right closeout

```text
Principles applied: requirements fit (R0.2 only; topics, encoding, DLQ, wiring deferred), small public
  surface (Producer 4 methods, Consumer 3), side effects isolated (native client only in ./kafka; pure
  config builder and error mapping unit-tested), dependency direction (no new package edges), failure
  semantics (typed DeliveryError with reason and retriable; ConsumerHandlerError), enforcement (shared
  conformance suite on double and client; entry-point import check; partitioner vectors), security
  (no payloads in errors, no secrets), design it twice (research.md R8).
Required changes: none.
Enforcement gap: S4 latency, S6 soak and S8 compile are manual measurements, not CI gates; R1.7 and
  R2.7 turn latency into measured histograms.
Residual risk: a native-addon crash under a future Bun upgrade (re-run S2–S6 on each Bun upgrade, noted
  in docs/capabilities.md); local latency understates production (dev Redpanda relaxes fsync).
```
