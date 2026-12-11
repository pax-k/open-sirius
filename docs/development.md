# Local development

How to set up, run and debug open-sirius on one machine. Commands and dependency versions live in
[package.json](../package.json); ports live in `PORTS` in
[packages/config](../packages/config/src/index.ts). This page explains them and doesn't override
them. Testing conventions are in [testing.md](testing.md).

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| [Bun](https://bun.sh) | 1.4 | Everything: runtime, package manager, test runner, bundler |
| Docker with Compose v2 | Recent | The infrastructure in `infra/compose` (not used by the mocks yet) |
| [uv](https://docs.astral.sh/uv/) | Recent | Only to install or upgrade the Spec Kit CLI (`specify`). The Claude Code skills under `.claude/skills` are already checked in |

Install the Spec Kit CLI, if you need it:

```bash
uv tool install specify-cli --from git+https://github.com/github/spec-kit.git
```

## Setup

```bash
bun install            # install every workspace's dependencies (isolated linker)
cp .env.example .env   # local defaults; Bun loads .env automatically
bun test               # unit tests, no infrastructure needed
bun run typecheck      # TypeScript check of the whole repo
bun run dev:loop       # ad-server, tracker and console (mocks)
bun run listen         # in another terminal: one fake listener requests a VAST ad
```

## Environment

Bun loads `.env` automatically, so there's no dotenv. Every value in
[.env.example](../.env.example) is a local default, never a real secret.

Today the code reads only `<SERVICE>_PORT`, `<SERVICE>_URL` (through `servicePort()` and
`serviceUrl()` in packages/config) and `NODE_ENV` (the console bundles for production when it is
`production`). Every other variable is for a later roadmap entry. The entry that first reads a
variable owns its final name and format.

| Variable | Default | First read by |
|---|---|---|
| `<SERVICE>_PORT`, `<SERVICE>_URL` | From `PORTS` (see [Ports](#ports)) | Today, packages/config |
| `NODE_ENV` | unset (development) | Today, `apps/console/src/index.ts` |
| `EVENT_SIGNING_SECRET` | `dev-only-change-me` | [R0.6](../ROADMAP.md#r0-foundations) (tracking token) |
| `KAFKA_BROKERS` | `localhost:19092` | [R0.2](../ROADMAP.md#r0-foundations) |
| `PANDAPROXY_URL` | `http://localhost:18082` | [R0.2](../ROADMAP.md#r0-foundations), only if Pandaproxy wins |
| `DATABASE_URL` | `postgres://sirius:sirius@localhost:5432/sirius` | [R0.3](../ROADMAP.md#r0-foundations) |
| `VALKEY_URL` | `redis://localhost:6379` | [R0.5](../ROADMAP.md#r0-foundations) |
| `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` | `http://localhost:8123`, `sirius`, `sirius` | [R0.5](../ROADMAP.md#r0-foundations) |
| `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | `http://localhost:9000`, `sirius`, `sirius-dev-only` | [R0.5](../ROADMAP.md#r0-foundations) |
| `S3_BUCKET` | commented out | [R0.5](../ROADMAP.md#r0-foundations) decides names and layout; snapshots from [R1.3](../ROADMAP.md#m1-direct-sold-loop) |
| `SCHEMA_REGISTRY_URL` | `http://localhost:18081` | [R0.6](../ROADMAP.md#r0-foundations) (JSON Schema export) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4318` | [R0.7](../ROADMAP.md#r0-foundations) |
| `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG`, `OTEL_SDK_DISABLED`, `OBS_TRUST_INBOUND_TRACEPARENT` | commented out | [R0.7](../ROADMAP.md#r0-foundations) ([Observability](../ARCHITECTURE.md#observability)) |
| `SIGNOZ_URL`, `SIGNOZ_API_KEY` | `http://localhost:3301`; the key only in your shell | `scripts/signoz.ts` and agents ([observability.md](observability.md)) |
| `DSP_URLS` | `http://localhost:4090/bid` (the mock DSP in `sim`) | [R3.1](../ROADMAP.md#m3-programmatic) |
| `LLM_GATEWAY_URL` | `http://localhost:4400` (LiteLLM; Ollama is `http://localhost:11434`) | [R5.2](../ROADMAP.md#m5-onboarding-with-ai) |

The Postgres, ClickHouse and MinIO credentials must match
[infra/compose/docker-compose.yml](../infra/compose/docker-compose.yml).

## Ports

Generated from `PORTS` in [packages/config](../packages/config/src/index.ts). If this table and
`PORTS` disagree, `PORTS` wins. Regenerate it with:

```bash
bun -e 'import { PORTS } from "./packages/config/src/index.ts"; for (const [s, p] of Object.entries(PORTS)) console.log(`| \`${s}\` | ${p} | \`${s.toUpperCase().replaceAll("-", "_")}_PORT\` |`)'
```

| Service | Port | Override |
|---|---|---|
| `console` | 3000 | `CONSOLE_PORT` |
| `ad-server` | 4000 | `AD_SERVER_PORT` |
| `rtb-gateway` | 4001 | `RTB_GATEWAY_PORT` |
| `tracker` | 4002 | `TRACKER_PORT` |
| `log-ingest` | 4003 | `LOG_INGEST_PORT` |
| `stream-workers` | 4004 | `STREAM_WORKERS_PORT` |
| `ssai-stitcher` | 4005 | `SSAI_STITCHER_PORT` |
| `campaign-api` | 4010 | `CAMPAIGN_API_PORT` |
| `snapshot-builder` | 4011 | `SNAPSHOT_BUILDER_PORT` |
| `pacing-controller` | 4012 | `PACING_CONTROLLER_PORT` |
| `billing` | 4013 | `BILLING_PORT` |
| `media-worker` | 4014 | `MEDIA_WORKER_PORT` |
| `onboarding` | 4015 | `ONBOARDING_PORT` |
| `reporting-api` | 4016 | `REPORTING_API_PORT` |
| `sim` | 4090 | `SIM_PORT` |

`<SERVICE>_URL` (for example `TRACKER_URL`) overrides the whole base URL a service uses to reach
another one. The default is `http://localhost:<port>`.

## Compose profiles

The apps run on the host. Only the infrastructure runs in Docker, from
[infra/compose/docker-compose.yml](../infra/compose/docker-compose.yml). Each service's role is in
[ARCHITECTURE.md: Infrastructure](../ARCHITECTURE.md#infrastructure-docker-compose).

| Profile | Starts | Host ports | First needed by | Apps that use it |
|---|---|---|---|---|
| `core` | `postgres`, `valkey`, `redpanda`, `redpanda-console`, `clickhouse`, `minio` | Postgres 5432; Valkey 6379; Redpanda Kafka 19092, schema registry 18081, Pandaproxy 18082, admin 9644; Redpanda Console 8080; ClickHouse HTTP 8123; MinIO API 9000, console 9001 | [R0.1](../ROADMAP.md#r0-foundations) (CI integration tests), then R0.2 (Redpanda), R0.3 (Postgres), R0.5 (Valkey, ClickHouse, MinIO) | Every app except `console`, `sim` and `ssai-stitcher` |
| `obs` | SigNoz: `signoz-signoz-0` (UI, query API), `signoz-ingester` (OTLP), `signoz-mcp` (agents), plus its own ClickHouse, Keeper and migrator jobs ([infra/compose/signoz](../infra/compose/signoz/README.md)). Needs ~4 GB for Docker | SigNoz UI 3301; OTLP gRPC 4317, HTTP 4318; MCP 8000 (loopback) | [R0.7](../ROADMAP.md#r0-foundations) | Every app, through packages/obs |
| `stream` | `stream-origin` (Caddy serving [infra/compose/stream](../infra/compose/stream/README.md)) | 8088 | [R4.2](../ROADMAP.md#m4-audio-delivery) | `ssai-stitcher` |
| `ai` | `ollama`, `litellm` | Ollama 11434; LiteLLM 4400 | [R5.2](../ROADMAP.md#m5-onboarding-with-ai) | `onboarding` (through packages/ai) |

```bash
bun run infra:up      # core only
docker compose -f infra/compose/docker-compose.yml --profile core --profile obs up -d   # core + obs (or `bun run infra:obs` for obs alone)
bun run infra:down    # stop every profile; volumes are kept
```

Known gaps in the compose file: seven images use `latest` or `main-latest` tags instead of pinned
versions, and `redpanda`, `clickhouse` and `minio` have no healthchecks, so a script can't wait
for them to be ready. R0.1 pins the tags and adds the healthchecks, because CI runs integration tests against `core`.

Nothing creates buckets, topics or tables yet. The entry that first needs each one creates it:
ClickHouse migrations in `infra/clickhouse/` and MinIO buckets (R0.5), schema registry subjects
(R0.6), and each Kafka topic in the entry its [Defined in](../ARCHITECTURE.md#kafka-topics) column names.

## Local topology

Target wiring: the mocks don't connect to any container yet. Edges follow the Reads and Writes
columns in [ARCHITECTURE.md: Apps](../ARCHITECTURE.md#apps).

```mermaid
flowchart LR
  subgraph host["Host: bun run dev"]
    console["console :3000"]
    ad["ad-server :4000"]
    rtb["rtb-gateway :4001"]
    tracker["tracker :4002"]
    logingest["log-ingest :4003"]
    workers["stream-workers :4004"]
    ssai["ssai-stitcher :4005"]
    campaign["campaign-api :4010"]
    snap["snapshot-builder :4011"]
    pacer["pacing-controller :4012"]
    billing["billing :4013"]
    media["media-worker :4014"]
    onboarding["onboarding :4015"]
    reporting["reporting-api :4016"]
    sim["sim :4090 (mock DSP, fake listener)"]
  end

  subgraph core["Compose profile: core"]
    pg[("postgres :5432")]
    valkey[("valkey :6379")]
    redpanda[("redpanda :19092, registry :18081")]
    rpconsole["redpanda-console :8080"]
    ch[("clickhouse :8123")]
    minio[("minio :9000, console :9001")]
  end

  subgraph obs["Compose profile: obs"]
    signoz["SigNoz: UI :3301, OTLP :4318, MCP :8000"]
  end

  subgraph stream["Compose profile: stream"]
    origin["stream-origin :8088"]
  end

  subgraph ai["Compose profile: ai"]
    litellm["litellm :4400"] --> ollama["ollama :11434"]
  end

  console --> campaign & reporting & onboarding
  campaign --> pg & minio
  snap --> pg & minio & valkey
  ad --> minio & valkey
  ad --> rtb --> sim
  rtb --> minio & redpanda
  sim -- "GET /vast, beacons" --> ad & tracker
  tracker --> redpanda
  logingest --> minio & redpanda
  workers <--> redpanda
  workers --> valkey
  redpanda -- Kafka engine --> ch
  rpconsole --> redpanda
  pacer --> valkey & ch & pg
  billing --> ch & pg
  media --> minio & pg
  onboarding --> pg & litellm
  reporting --> ch
  ssai --> origin & ad & tracker
  host -. "OTLP (R0.7)" .-> signoz
```

## Common commands

Root scripts in [package.json](../package.json):

| Script | What it does |
|---|---|
| `bun run dev` | Starts every app with `bun --hot` (server reload on save; the console's browser HMR is off) |
| `bun run dev:loop` | Starts only `ad-server`, `tracker` and `console` (mocks) |
| `bun run listen` | Runs `apps/sim/src/listener.ts`: one GET `/vast` to `ad-server`, prints the reply, exits. Fires no beacons yet. Needs `dev` or `dev:loop` running |
| `bun run build` | Compiles each app to a single binary in `apps/<app>/dist/` (`bun build --compile`; the console runs `apps/console/build.ts` so Tailwind is included) |
| `bun run test` | Same as `bun test`: unit tests across the repo |
| `bun run typecheck` | `tsc --noEmit` over the whole repo |
| `bun run infra:up` | Starts the `core` Compose profile in the background |
| `bun run infra:down` | Stops every Compose profile; keeps volumes |
| `bun run infra:obs` | Starts the `obs` profile (SigNoz); first run needs the admin sign-up in [observability.md](observability.md#run-it) |
| `bun run signoz <cmd>` | Queries SigNoz: slow spans, errors, p99, a trace, its logs ([observability.md](observability.md#cli-fallback)) |
| `bun run roadmap:graph` | Regenerates the dependency graph in ROADMAP.md from its tables; add `--check` to fail if it is out of date |

Each app also has `dev` (`bun --hot`), `start` (no reload) and `build`. Run one app with
`bun run --filter @open-sirius/<app> dev`, or `bun run dev` from its directory.

## Troubleshooting

**Console changes don't show up in the browser.** Browser HMR is off on purpose because it crashes
TanStack Router (see [capabilities.md: Open risks](capabilities.md#open-risks)). `bun --hot` still
reloads the server; refresh the page after an edit. Don't turn `hmr` back on in
`apps/console/src/index.ts` until that risk is cleared.

**Console pages have no styling.** Tailwind runs through `bun-plugin-tailwind`, which Bun loads from
`apps/console/bunfig.toml`, so start the console from `apps/console` (`bun run dev` there, or the
root `--filter` scripts). A compiled build must go through `apps/console/build.ts`.

**`Cannot find module '@open-sirius/…'` or a missing third-party package.** Bun's isolated linker
gives each workspace only the dependencies it declares. Add the import to that app's or package's
`package.json` (`"workspace:*"` for internal packages, `"catalog:"` for shared versions), then run
`bun install`. If a third-party package still breaks, see the isolated-linker row in
[capabilities.md: Open risks](capabilities.md#open-risks).

**`EADDRINUSE` or a port already in use.** A previous `bun run dev` may still be running. List
what listens on the service ports, then stop it by PID:

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -E ':(3000|40[0-9]{2})\b'   # app ports
lsof -nP -iTCP:4000 -sTCP:LISTEN                               # one port
kill <pid>
```

A Compose port (5432, 6379, 8080, …) can clash with a database or tool already running on the
host. Stop the local one, or change the host side of that mapping in the compose file locally.

**`bun run listen` prints `could not reach ad-server`.** Start `bun run dev` or
`bun run dev:loop` first.

**ClickHouse rejects a connection.** Compose creates user `sirius` with password `sirius`; an
unauthenticated URL fails. Use the `CLICKHOUSE_USER` and `CLICKHOUSE_PASSWORD` values from
`.env.example`.

**Start the infrastructure from scratch.** This deletes every local volume (Postgres, Redpanda,
ClickHouse, MinIO and Ollama data):

```bash
docker compose -f infra/compose/docker-compose.yml --profile '*' down -v
```
