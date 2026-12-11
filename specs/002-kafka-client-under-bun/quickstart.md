# Quickstart: validate R0.2

Run from the repository root on the Bun version pinned by R0.1. Contracts:
[contracts/events-bus.md](contracts/events-bus.md); checks and thresholds:
[research.md R2](research.md#r2-spike-checks-thresholds-and-decision-rule).

## 1. Clean install (S1)

```bash
rm -rf node_modules && bun install --frozen-lockfile
```

Expect: `@confluentinc/kafka-javascript` installs from a prebuilt binary (no `node-gyp` build in the log).
In CI, R0.1's `clean-install` check is green.

## 2. Unit tests, no containers (US4, SC-007)

```bash
bun test packages/events
```

Expect: `partitionForKey` vector tests, the adapter's pure helper tests and the conformance suite against
`InMemoryBus` (C1–C10) pass; the import check confirms `src/index.ts` and `src/testing/index.ts` don't load
the Kafka library. `bun test` at the root passes with Docker stopped.

## 3. Integration tests (US2, US3, SC-002, SC-003, SC-005, SC-006, SC-008)

```bash
cp -n .env.example .env
bun run infra:up
bun run test:integration
```

Expect: the conformance suite against Redpanda (C1–C10), the 1,000-key partitioner check (S7), the outage
tests (unreachable broker; `docker compose pause`/`unpause redpanda`, S3), the no-loss check across a pause
(SC-002) and the exit probe (S5) pass. No `test.r02.*` topic is left afterwards:

```bash
docker compose -f infra/compose/docker-compose.yml exec redpanda rpk topic list | grep test.r02 || echo clean
```

## 4. Latency, soak and compiled binary (S4, S6, S8)

```bash
bun packages/events/scripts/kafka-bench.ts latency   # p50/p99/p999 of send-to-ack, 50 concurrent senders
bun packages/events/scripts/kafka-bench.ts soak      # 5 min at 1,000 records/s; RSS and loss report
bun build --compile packages/events/scripts/kafka-bench.ts --outfile packages/events/dist/kafka-bench && packages/events/dist/kafka-bench latency --records 1000
```

Expect: p99 ≤ 10 ms; soak with 0 lost and RSS growth ≤ 1.5×; the compiled run's outcome is recorded either
way. Record every number in research.md R2 "Spike results".

## 5. Mock markers and docs

```bash
grep -rnE "MOCK\([^)]*R0\.2[,)]" apps packages scripts infra docs   # expect no output
grep -rn "InMemoryBus" apps packages --include=*.ts | grep -v "packages/events/src/testing\|\.test\.ts"   # expect no output
bun run typecheck && bun run roadmap:graph --check
```
