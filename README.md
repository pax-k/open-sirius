# open-sirius

An open-source audio ad platform in the style of AdsWizz, built as a Bun monorepo. It serves ads
into live streams and podcasts, runs an OpenRTB exchange, counts delivery from an event pipeline
that feeds reports and billing, and uses AI to help onboard new data sources.

> **Status:** scaffolded with mocks. Every app returns dummy data (look for `// MOCK(` markers).
> Next: the R0 foundations in [ROADMAP.md](ROADMAP.md).

## What it does

- **Publishers:** VAST 4.x ad zones, ads stitched into live HLS streams on the server (SSAI), and
  podcast impressions counted from CDN logs.
- **Advertisers and ad ops:** campaigns, line items, budgets, targeting, even pacing, frequency
  caps and near-real-time delivery reports.
- **Programmatic:** OpenRTB 2.6 auctions against several DSPs within one deadline, with deals and
  floors.
- **Data and AI:** AI-proposed field mappings for new sources, checked by validators and approved
  by a person; a daily billing ledger.

Features, targets, limits and open risks: [docs/capabilities.md](docs/capabilities.md).

## Architecture at a glance

```mermaid
flowchart LR
  console --> campaign[campaign-api] --> pg[(Postgres)]
  pg --> snap[snapshot-builder] --> minio[(MinIO)]
  minio --> ad[ad-server]
  player[player / SSAI] --> ad
  ad <--> valkey[(Valkey)]
  ad --> rtb[rtb-gateway] --> dsps[DSPs]
  player --> tracker --> kafka[(Redpanda)]
  kafka --> workers[stream-workers] --> valkey
  kafka --> ch[(ClickHouse)] --> reporting[reporting-api]
```

Built with Bun and TypeScript, Hono services, a React and TanStack console, and Postgres, Valkey,
Redpanda, ClickHouse and MinIO in Docker Compose. The full design (services, state ownership,
flows, failure policy, stack) is in [ARCHITECTURE.md](ARCHITECTURE.md). Conventions follow
Better-T-Stack, with documented divergences ([ADR 0007](docs/adr/0007-bun-hono-react-tanstack.md)).

## Quick start

Needs Bun and Docker; see [docs/development.md](docs/development.md) for versions.

```bash
bun install            # install dependencies
cp .env.example .env   # local defaults; see docs/development.md for what each variable does
bun test               # unit tests, no infrastructure needed
bun run dev:loop       # only ad-server, tracker and console (mocks); `bun run dev` starts every app
```

In another terminal:

```bash
bun run listen                       # sim: one fake listener requests a VAST ad from ad-server (needs dev or dev:loop running)
curl -s http://localhost:3000/healthz  # the console is up; open the same host in a browser
```

The mocks don't use the Compose infrastructure yet. Ports, Compose profiles, every script and
troubleshooting are in [docs/development.md](docs/development.md).

## Spec-driven workflow

Work moves from mocks to real code one roadmap entry at a time, with
[GitHub Spec Kit](https://github.com/github/spec-kit) ([ADR 0008](docs/adr/0008-spec-driven-development.md)).
[ROADMAP.md](ROADMAP.md) gives the order and each entry's ID (for example R1.7), and
[the constitution](.specify/memory/constitution.md) holds the rules every spec and plan is checked
against. Each entry runs through `/speckit-specify` → `/speckit-plan` → `/speckit-tasks` →
`/speckit-analyze` → `/speckit-implement` → `/speckit-converge` in Claude Code. How to pick an entry
and record its spec: [ROADMAP.md: How to use it](ROADMAP.md#how-to-use-it).

## Documentation map

| Doc | What's in it |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Design: services, state ownership, flows, failure policy, latency budgets, data layout, stack |
| [ROADMAP.md](ROADMAP.md) | Order, scope and status of work; entry IDs |
| [Constitution](.specify/memory/constitution.md) | Rules and gates every spec, plan and change is checked against |
| [docs/capabilities.md](docs/capabilities.md) | Features, targets, capacity estimates, limits and the living list of open risks |
| [docs/development.md](docs/development.md) | Local setup, env vars, ports, Compose profiles and topology, scripts, troubleshooting |
| [docs/testing.md](docs/testing.md) | Testing conventions: unit and integration tests, fixtures |
| [docs/observability.md](docs/observability.md) | Running SigNoz; reading traces, errors and logs to check a change (people and agents) |
| [docs/adr/](docs/adr/README.md) | Architecture decision records (why each major choice was made), with a [template](docs/adr/template.md) |
| [docs/domain/ad-tech-101.md](docs/domain/ad-tech-101.md) | The ad-tech ecosystem and what makes audio different |
| [docs/domain/standards.md](docs/domain/standards.md) | VAST, OpenRTB, privacy, podcast measurement: what we use and when |
| [docs/domain/glossary.md](docs/domain/glossary.md) | Ad-tech and open-sirius terms |
| [CLAUDE.md](CLAUDE.md) | Agent guide: Spec Kit workflow, rules that are easy to break, where each fact lives, Bun conventions |
| `apps/*/README.md` (for example [ad-server](apps/ad-server/README.md)) | Each app's role, endpoints today, how to run it, what is mocked |
| [infra/compose/stream/README.md](infra/compose/stream/README.md) | The sample HLS station for SSAI |

New to ad tech? Read the 101, then ARCHITECTURE.md, then the ADRs.
