# schema: agent notes

Contract package with the canonical model, event payloads and hot-path request parameters; exports
and purpose are in the TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- This is the one home of event payloads, the canonical model and the hot-path request parameters
  (ad request, beacon URL). Change a shape here first, in the plan of the feature that needs it;
  consumers import it and never copy it ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Every contract here gets a `*.contract.test.ts` that the producer and the consumer both run
  ([docs/testing.md](../../docs/testing.md#contract-tests)).
- Money fields are `Micros` (integer micros), named `...Micros`; never add a float price field
  ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- Beacon events carry an `eventId` and are keyed by it, never by line item
  ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth), [ADR 0006](../../docs/adr/0006-event-keying-and-dedupe.md)).
- No I/O and no imports of other workspaces: everything else depends on this package.
- `TOPICS` is here only until R0.6 moves it to `packages/events`, the home of topic names and keys;
  don't add topics here ([Kafka topics](../../ARCHITECTURE.md#kafka-topics)).

## Working on it

- Entries: R0.6 (Zod schemas, JSON Schema export, `packages/api` inputs on them, beacon URL
  parameters) in [ROADMAP.md](../../ROADMAP.md#r0-foundations); R1.1 (model fields) and R3.3 (deals)
  extend it. Markers: `grep -rn "MOCK(" packages/schema/src`
- Tests: `bun test packages/schema`. There is no test file yet; R0.6 adds the contract tests.
- A field change ripples to `packages/db`, `packages/api`, `decisioning`, `events`, `openrtb` and
  `testkit`; run `bun run typecheck` across the repo, not only this folder.
