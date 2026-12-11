# Testing

How open-sirius is tested, and which kind of test each change needs. The rules themselves are in
[the constitution](../.specify/memory/constitution.md) (Principles IV, V and VII, and the
Development Workflow); this page explains how to follow them.

> **Today:** only unit tests exist. [R0.1](../ROADMAP.md#r0-foundations) adds the integration-test
> setup, golden fixtures and CI described below. Until then, `bun test` is the only gate.

## Kinds of test

| Kind | File name | Runs with | Needs | Written when |
|---|---|---|---|---|
| Unit | `*.test.ts` next to the code | `bun test` | Nothing | Every change. Pure packages (`decisioning`, `pacing`, `identity`) are covered entirely by unit tests |
| Integration | `*.integration.test.ts` | `bun run test:integration` | The Compose profiles the code talks to (`core` by default) | A change that reads or writes Postgres, Valkey, Kafka, ClickHouse or MinIO |
| Contract | `*.contract.test.ts` in the contract's home package | Both sides import and run it | Usually nothing; Valkey for key layouts and Lua scripts | A new or changed contract ([homes](../.specify/memory/constitution.md#v-contracts-before-code)) |
| Golden | Fixtures in `packages/testkit/fixtures/{vast,openrtb}/` | `bun test` | Nothing | A change to VAST or OpenRTB output |
| Acceptance | `apps/sim` scenarios | `bun run test:integration` | Compose plus the apps under test | Each milestone's acceptance entry (R1.10, R2.7, R3.6, R4.5, R5.5) |
| Latency and load | `apps/sim` load generator | Manually, and in R2.7 | Compose, the `obs` profile (read results in SigNoz: [observability.md](observability.md)) | Changes to per-request code, checked against [latency budgets](../ARCHITECTURE.md#latency-budgets) |

`bunfig.toml` excludes `*.integration.test.ts` from `bun test`, so unit tests never need
infrastructure. Start Compose first for the rest:

```bash
bun run infra:up
bun run test:integration
```

## Unit tests

- Use `bun:test` (`import { test, expect } from "bun:test"`). No Jest or Vitest.
- Each app has `src/app.test.ts`, which calls `app.request(...)` on the Hono app without starting a
  server. Background loops are started with `start()`, never on import, so tests don't leak timers.
- Pass time in explicitly (an injected clock or a `now` argument) instead of reading `Date.now()`,
  so pacing, leases and day boundaries can be tested without waiting.

## Integration tests

- Each test creates its own data (unique IDs, its own Kafka topic suffix or Valkey key prefix) and
  cleans up after itself, so tests can run in parallel and against a reused Compose stack.
- Connection settings come from `.env` (see [development.md](development.md#environment)).
- Failure behavior ([failure policy](../ARCHITECTURE.md#failure-policy)) is tested here: stop or
  pause the dependency, then check what the service does.

## Contract tests

A contract lives in one home package (for example the beacon schemas in `packages/schema`, the
Valkey key layouts in `packages/pacing`). Its `*.contract.test.ts` exports checks that both the
provider and the consumer run against their own code:

- The provider checks that what it produces passes the contract.
- The consumer checks that it accepts every example in the contract, and rejects the invalid ones.

When one side is built in a later roadmap entry, that entry adds its side of the test. When the
consumer is outside the repo (players, real DSPs, buyers), golden fixtures and the mock DSPs in
`apps/sim` stand in for it.

## Golden fixtures

VAST and OpenRTB output is compared byte for byte with files in `packages/testkit/fixtures/`. To
change the output on purpose, update the fixture in the same change and say why in the review.
Never update a fixture just to make a test pass.

## Test doubles

In-memory versions of stores and buses (`InMemoryBus`, `InMemoryOutbox`, `InMemoryJobQueue`,
`InMemoryCampaignStore`) are for tests only. Each lives in a `testing` export of the package whose
interface it implements (for example `@open-sirius/events/testing`) or in `packages/testkit`.
Production code never imports them. Today some of them are still in the main exports, marked
`// MOCK(Rx.y)`; the entry named in the marker moves them.

## Gates

Every feature must pass these before its roadmap entry is marked done:

```bash
bun run typecheck
bun test
bun run test:integration   # for features that touch infrastructure
bun run roadmap:graph --check
```

Plus `/speckit-analyze` with no CRITICAL issues before implementing, and `/speckit-converge` with no
remaining tasks after.
