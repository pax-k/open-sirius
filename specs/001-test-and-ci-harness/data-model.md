# Data model: Test and CI harness (R0.1)

R0.1 adds no persistent state, no Kafka topic and no table: nothing for the ARCHITECTURE.md
[State and counters](../../ARCHITECTURE.md#state-and-counters) or
[Kafka topics](../../ARCHITECTURE.md#kafka-topics) tables. The entities below are in-repo files and
types. Exact shapes: [contracts/](contracts/).

| Entity | Where | Fields | Rules |
|---|---|---|---|
| Golden case | `packages/testkit/src/goldens/<kind>.ts` | `name`, `input` | Name matches `^[a-z0-9]+(-[a-z0-9]+)*$`, unique per kind; exactly one fixture file per case |
| Golden fixture | `packages/testkit/fixtures/<kind>/<name>.<ext>` | Exact expected bytes | Never rewritten by the harness; `-text` in `.gitattributes`; no orphan files |
| Golden result | `compareGolden()` return value | `ok`, or `offset`, `line`, `column`, `expected`, `actual` | Pure; `line`/`column` 1-based |
| Seed probe | `infra/compose/core-probes.ts` | Service name (key), `env`, `probe()` | One per `core` service; 3 s limit; errors name service and address, never credentials; read only |
| Compose service (checked) | `infra/compose/docker-compose.yml` | `image`, `profiles`, `healthcheck`, `depends_on` | Tag rule for every image; healthcheck for `core` data services; console waits for healthy `redpanda` |
| CI check | `.github/workflows/ci.yml` job | Job id, steps, timeout | Five ids, stable names (required status checks) |
| Pinned toolchain | Root `package.json` `packageManager` | `bun@<version>` | `Bun.version` must equal it (unit check); CI reads it |

No state transitions.
