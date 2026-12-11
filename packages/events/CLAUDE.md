# events: agent notes

Contract package for the signed tracking token, dedupe keys and window, and the Kafka producer
interface, becoming an adapter package when R0.2 adds the Kafka wrapper; exports and purpose are in
the TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- Home of the signed tracking token and of Kafka topic names, keys and DLQ rules. Change them here
  first and keep their contract tests here ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
  Topic rows (producer, key) live in [Kafka topics](../../ARCHITECTURE.md#kafka-topics); add a row
  when you add a topic ([constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- `beacons.*` are keyed by `event_id`, `auctions` by `request_id`, DLQs keep the original key; never
  key by line item ([ADR 0006](../../docs/adr/0006-event-keying-and-dedupe.md)).
- From R0.6 the token carries an issue time and maximum age, and verification rejects expired
  tokens; the maximum age bounds overspend ([ADR 0009](../../docs/adr/0009-billing-from-deduplicated-events.md), [budget leases](../../ARCHITECTURE.md#budget-leases)).
- `tracker` uses this per beacon: token verification stays in memory, and the only I/O on that
  path is the Kafka produce ([latency budgets](../../ARCHITECTURE.md#latency-budgets)). When Kafka
  is down, `tracker` replies 503 ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- `InMemoryBus` is a test double. Production code must not import it; R0.2 moves it to a `testing`
  export ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them), [docs/testing.md](../../docs/testing.md#test-doubles)).
- Not pure: it uses crypto and the clock. Keep time injectable (`now` arguments) for tests.

## Working on it

- Entries: R0.2 (Kafka wrapper, `testing` export), R0.6 (token format, topic names moved from
  `packages/schema`) in [ROADMAP.md](../../ROADMAP.md#r0-foundations); R1.7 and R1.8 consume it.
  Markers: `grep -rn "MOCK(" packages/events/src`
- Tests: `bun test packages/events` for unit tests; the Kafka wrapper gets `*.integration.test.ts`
  against Redpanda ([docs/testing.md](../../docs/testing.md#integration-tests)).
- `DedupeWindow` is layer 1 of dedupe, per partition in `stream-workers`; it is per-instance memory,
  not state ([constitution definitions](../../.specify/memory/constitution.md#definitions)).
