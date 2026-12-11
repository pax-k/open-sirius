# Contract: test commands, Compose readiness and CI checks

- **Home:** the root `package.json` (`scripts`, `packageManager`), the root `bunfig.toml`,
  `infra/compose/docker-compose.yml` with `infra/compose/core-probes.ts`, and
  `.github/workflows/ci.yml`. Not a Principle V service contract; it is the interface every later
  roadmap entry and the owner's branch protection rely on. Tasks in tasks.md put it in place; docs/testing.md
  and docs/development.md link to it there.
- Choices: [research.md R1–R7](../research.md).

## Commands (run from the repository root)

| Command | Runs | Needs | Exit code |
|---|---|---|---|
| `bun test` | Every `*.test.ts` except `**/*.integration.test.ts`, including golden tests and the Compose and toolchain checks | Nothing | Non-zero on any failure |
| `bun run test:integration` | Only `*.integration.test.ts` | `core` profile up, `.env` from `.env.example` | Non-zero on any failure, or when no integration test file matches |
| `bun run typecheck` | `tsc --noEmit` over `apps`, `packages`, `scripts`, `infra` | Nothing | Non-zero on a type error |
| `bun run roadmap:graph --check` | Graph freshness | Nothing | Non-zero when stale |
| `bun run infra:up` | `core` profile, detached, waiting until healthy (`--wait`) | Docker | Non-zero when a service is not healthy in time |

`bun run infra:up` gains `--wait` so local and CI start the stack the same way.

## Compose readiness

- Tag rule, for every image in every profile: the image has an explicit tag (text after the last `:`
  that is not part of a registry port), the tag is not `latest` or `main-latest`, and it either contains
  `\d+\.\d+` (for example `25.12.5`, `v0.154.0`, `0.8.1-pg17`, `main-v1.80.0-stable`) or matches
  `^RELEASE\.\d{4}-\d{2}-\d{2}` (MinIO). `valkey:8`, `caddy:2` and `pg17` fail.
- `core` data services with a healthcheck: `postgres`, `valkey`, `redpanda`, `clickhouse`, `minio`.
- `redpanda-console`: `depends_on.redpanda.condition: service_healthy`.
- `coreProbes` (in `infra/compose/core-probes.ts`) has exactly one entry per `core` service:

```ts
export interface CoreProbe {
  /** Env variable names it reads (from .env.example). */
  readonly env: readonly string[];
  /** Resolves when reachable; rejects with an Error naming the service and address, never credentials. */
  probe(env: Record<string, string | undefined>, signal: AbortSignal): Promise<void>;
}
export const PROBE_TIMEOUT_MS = 3_000;
export const coreProbes: Readonly<Record<"postgres" | "valkey" | "redpanda" | "redpanda-console" | "clickhouse" | "minio", CoreProbe>>;
```

| Service | Env | Reachable means |
|---|---|---|
| `postgres` | `DATABASE_URL` | `select 1` returns 1 |
| `valkey` | `VALKEY_URL` | `PING` returns `PONG` |
| `redpanda` | `KAFKA_BROKERS`, `SCHEMA_REGISTRY_URL`, `PANDAPROXY_URL` | TCP connect to the first broker; `GET /subjects` 200; `GET /topics` 200 |
| `redpanda-console` | `REDPANDA_CONSOLE_URL` (new) | `GET /` 2xx |
| `clickhouse` | `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` | `GET /ping` is `Ok.`; `SELECT 1` with credentials returns `1` |
| `minio` | `S3_ENDPOINT` | `GET /minio/health/live` 200 |

## CI checks (`.github/workflows/ci.yml`)

Triggers: `pull_request`; `push` to `main`. Permissions `contents: read`. Concurrency per ref, cancel in
progress. Runner `ubuntu-24.04`. Actions pinned by commit SHA. Bun from `packageManager`.

| Check (job id) | Gate | Timeout (min) |
|---|---|---|
| `typecheck` | `bun run typecheck` | 10 |
| `unit` | `bun test` | 10 |
| `roadmap-graph` | `bun run roadmap:graph --check` | 5 |
| `clean-install` | `bun install --frozen-lockfile` on a cache-free runner, then typecheck and `bun test` | 10 |
| `integration` | `core` up with `--wait --wait-timeout 180`, `bun run test:integration`, logs on failure, `down -v` always | 15 |

These five job ids are the names the owner marks as required status checks. Renaming one is a
breaking change for branch protection and must be announced in the PR.
