# pacing-controller: agent notes

Pipeline worker that compares each line item's spend to its plan and writes a throttle probability for `ad-server` ([flow 4](../../ARCHITECTURE.md#4-pacing-and-billing)). Endpoints and what is mocked are in [README.md](README.md).

## Rules here

- Only writer of the pacing throttle `pace:{li}` in Valkey; it reads `spend:{li}` (written by `stream-workers`) and never writes it ([State and counters](../../ARCHITECTURE.md#state-and-counters), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- The controller math lives in the pure `packages/pacing`; this app only wires I/O around it ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)). Valkey key layouts also have their home there: build keys with its helpers, never by hand ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Spend comes from clean impressions only, never from decisions or auction wins ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)). Money is integer micros ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- Plans are read in the campaign's time zone and day-parts; pass time in explicitly rather than reading `Date.now()` ([docs/testing.md](../../docs/testing.md#unit-tests)).
- ClickHouse down: keep the last throttles ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- Budget enforcement is R2.4 (leases), not this app: throttles shape delivery but do not cap spend.

## Working on it

- Roadmap entries: R0.5 (readiness), R2.3 (the controller) in [ROADMAP.md](../../ROADMAP.md). Markers: `grep -rn "MOCK(" apps/pacing-controller/src`.
- Tests: `bun test apps/pacing-controller`. Unit tests call `app.request(...)`; the loop starts only through `start()`. Controller behavior is tested in `packages/pacing`; Valkey and ClickHouse wiring goes in `*.integration.test.ts` ([docs/testing.md](../../docs/testing.md)).
- `@open-sirius/pacing` is not a dependency yet; R2.3 adds it to `package.json` (isolated linker).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
