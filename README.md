# open-sirius

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**The open-source audio ad stack.** An ad server, live-stream ad insertion, an OpenRTB exchange,
an event pipeline that counts every listen, a billing ledger and AI-assisted data onboarding, in
one monorepo you can read, run and own.

> **Status: designed and scaffolded, not yet functional.** The architecture, rules and roadmap
> are written down. All 15 services run, but they return mock data (look for `// MOCK(` markers).
> Real behavior lands one [roadmap](ROADMAP.md) entry at a time, starting with the R0
> foundations. Contributions are welcome from the first entry on.

---

## Why open-sirius

Audio is one of the fastest-growing ad channels: streaming music, live radio online, and
podcasts. The technology behind it is almost entirely closed. Publishers rent their ad stack from
a handful of vendors, can't see how decisions are made, and can't change how their inventory is
counted or sold.

open-sirius aims to be the **reference implementation of audio ad tech in the open**:

- **Complete.** It covers the whole loop, from a listener's ad request to the line on an
  advertiser's invoice, not only one piece of it.
- **Audio-native.** It handles server-side stitching into live HLS, podcast measurement under IAB
  rules, loudness-normalized creatives, and the identity limits of cars and smart speakers.
- **Built to be trusted with money.** Spend and billing are counted only from ads that actually
  played. Every budget mechanism states how far it can overspend, and the ledger is append-only.
- **Designed in the open.** Every significant decision is an [ADR](docs/adr/README.md), every rule
  is in a [constitution](.specify/memory/constitution.md), and every feature is a spec before it
  is code.

It is modeled on how commercial audio platforms such as AdsWizz work. The
[gap map](docs/adswizz-gap-map.md) compares the two, capability by capability.

## What it does

The MVP (milestones R0–M5) delivers these:

| For | Capabilities |
|---|---|
| **Publishers** | VAST 4.x ad zones for any standard player · ads stitched into live HLS streams on the server (SSAI) · podcast impressions counted from CDN logs under IAB Podcast Measurement 2.x · loudness-normalized creatives (EBU R128) · competitive separation · ads.txt, sellers.json and SupplyChain |
| **Advertisers and ad ops** | Campaigns, line items, creatives, budgets and flights · targeting by zone, geography, device, day-part and frequency · even pacing in the campaign's time zone · frequency caps over any window · delivery, pacing and revenue reports about two minutes behind real time |
| **Programmatic** | OpenRTB 2.6 auctions against many DSPs within one deadline · private deals and price floors · billing notices sent only when the ad plays |
| **Data and money** | Connectors into one canonical schema · AI-proposed field mappings, checked by validators and approved by a person · a daily, append-only billing ledger |

Targets, capacity estimates, deliberate trade-offs and what is not covered yet:
[docs/capabilities.md](docs/capabilities.md).

## How it works

An ad's life crosses three planes, and each one scales, fails and deploys on its own.

```mermaid
flowchart LR
  subgraph control["Control plane: minutes"]
    console[console] --> campaign[campaign-api]
    campaign --> pg[(Postgres)]
    pg -- outbox --> snap[snapshot-builder]
    onboarding["onboarding + AI"]
    pacer[pacing-controller]
    billing[billing]
  end
  subgraph hot["Hot path: milliseconds"]
    ad[ad-server]
    rtb[rtb-gateway]
    tracker[tracker]
  end
  subgraph pipeline["Event pipeline: seconds"]
    kafka[(Redpanda)]
    workers[stream-workers]
    ch[(ClickHouse)]
  end
  snap -- versioned snapshot --> ad
  player["player / SSAI"] -- ad request --> ad
  ad -- OpenRTB --> rtb --> dsps[DSPs]
  ad <--> valkey[(Valkey)]
  player -- beacons --> tracker --> kafka --> workers
  workers -- "spend, caps" --> valkey
  kafka --> ch
  ch --> pacer -- throttles --> valkey
  ch --> billing
  ch --> reporting[reporting-api] --> console
```

1. **Configure.** Ad ops set up campaigns in the console. Each change is written to Postgres
   together with an outbox row, and `snapshot-builder` turns the changes into an immutable,
   versioned decision index.
2. **Decide.** A player or the SSAI stitcher asks `ad-server` for an ad. It decides from memory
   and Valkey only, with no database or LLM call per request, optionally runs an OpenRTB auction
   through `rtb-gateway`, and returns VAST with signed tracking URLs.
3. **Count.** The player's beacons go through `tracker` into Kafka. `stream-workers` drop
   duplicates and invalid traffic, then update spend and frequency caps from clean impressions
   only.
4. **Close the loop.** ClickHouse rollups feed pacing, near-real-time reports and a daily billing
   close that recomputes each day from deduplicated events into an append-only ledger.

The full design, with state ownership, every flow, the failure policy and latency budgets, is in
[ARCHITECTURE.md](ARCHITECTURE.md). The patterns behind it, mapped to where each one lives in the
repo, are in [docs/patterns-map.md](docs/patterns-map.md).

## Design principles

Seven rules from the [constitution](.specify/memory/constitution.md). Every spec and plan is
checked against them before any code is written.

1. **The hot path stays hot.** Ad decisions and beacons never wait on Postgres, ClickHouse or an
   LLM. Every path has a p99 [latency budget](ARCHITECTURE.md#latency-budgets).
2. **Impressions are the source of truth.** Spend, caps, billing and DSP billing notices come
   only from ads that played, never from decisions or auction wins.
3. **One writer per piece of state.** Every counter, snapshot and table has exactly one owning
   service ([State and counters](ARCHITECTURE.md#state-and-counters)).
4. **Pure core, thin apps.** Decisioning, pacing and identity are pure TypeScript with no I/O.
   They test in milliseconds and can be ported to Go, Rust or Java unchanged if Bun hits its
   limits.
5. **Contracts before code.** Every API, topic, key layout and wire format has one home package
   and a contract test.
6. **Stated failure behavior.** For every dependency, the design says what is served when it is
   down ([failure policy](ARCHITECTURE.md#failure-policy)). Listeners never hear silence.
7. **Replace mocks, never extend them.** The scaffold shrinks with every roadmap entry.

AI follows the same rules. It runs only in the control plane, as *propose, then verify*: a model
suggests, deterministic validators and a person decide
([ADR 0005](docs/adr/0005-genai-in-control-plane-only.md)).

## Roadmap

| Milestone | What it delivers |
|---|---|
| **R0 Foundations** | Test harness, Kafka under Bun, Postgres, job table, store clients, event schemas, observability, sign-in |
| **M1 Direct-sold loop** | Campaigns, snapshots, ad selection, beacons, clean events, delivery reports |
| **M2 Delivery control** | Consent and identity, spend and caps, pacing, budget leases, the billing close |
| **M3 Programmatic** | Bid fan-out with deadlines, winning-ad delivery, deals and floors, `burl`, supply transparency |
| **M4 Audio delivery** | Creative renditions, SSAI stitching, SSAI beacons, podcast log measurement |
| **M5 Onboarding with AI** | Connectors, an AI client with evals, reviewed mappings, backfill and live sync |
| M6 Forecasting | Inventory forecasts, guaranteed line items, predictive pacing, programmatic guaranteed |
| M7 Podcasts | Download-time insertion, episode targeting, host-read ads, listener signals, hosting |
| M8 Formats and creative | Creative review, companions, ad pods, dynamic creative, synthetic voice |
| M9 Data and measurement | Universal IDs, audiences, contextual and brand suitability, SIVT, attribution, privacy operations |
| M10 Publisher reach | Web and mobile SDKs, interactive ads, more stream protocols, multi-region |
| M11 Yield and enterprise | Floor optimization, buyer packages, real DSP integrations, invoicing, SSO |

Bold milestones are the MVP. From M1 on, every milestone ends with an acceptance entry that proves its
"done when" criterion against real infrastructure. Entries, dependencies and status:
[ROADMAP.md](ROADMAP.md).

## Built with

| Layer | Choice |
|---|---|
| Runtime, tests, bundler | [Bun](https://bun.com) and TypeScript |
| Services | Hono, with Zod contracts and typed RPC clients |
| Console | React, TanStack Router and Query, shadcn/ui on Tailwind v4 |
| Data | Postgres (Drizzle), Valkey, Redpanda (Kafka API), ClickHouse, MinIO |
| Observability | OpenTelemetry into SigNoz |
| AI | LiteLLM or Ollama behind a prompt registry with evals |

Everything runs locally with Docker Compose. Why each choice was made:
[ADR 0007](docs/adr/0007-bun-hono-react-tanstack.md) and the other [ADRs](docs/adr/README.md).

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
bun run listen                         # sim: one fake listener requests a VAST ad from ad-server
curl -s http://localhost:3000/healthz  # the console is up; open the same host in a browser
```

The mocks don't use the Compose infrastructure yet. Ports, Compose profiles, every script and
troubleshooting are in [docs/development.md](docs/development.md).

## How we build it

open-sirius is built spec-first, and it is built to be worked on by people and coding agents
together.

- **One roadmap entry, one spec.** Each entry runs through
  [GitHub Spec Kit](https://github.com/github/spec-kit): `/speckit-specify` → `/speckit-plan` →
  `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`
  ([ADR 0008](docs/adr/0008-spec-driven-development.md)). A plan that breaks a constitution rule
  is stopped before implementation.
- **Agents get the same guardrails as people.** [CLAUDE.md](CLAUDE.md) lists the rules that are
  easy to break and where each fact lives. Every app and package has its own `CLAUDE.md`.
- **Agents check their own work.** After changing per-request code, an agent reads the trace and
  p99 in SigNoz through its MCP server ([docs/observability.md](docs/observability.md)).
- **A simulator stands in for the world.** `apps/sim` provides mock DSPs, fake listeners and load
  tests, so every milestone can be proven end to end on a laptop.

## Contributing

Pick a `planned` entry in [ROADMAP.md](ROADMAP.md) whose dependencies are done, and follow
[How to use it](ROADMAP.md#how-to-use-it). Work that matches no entry starts as a new entry, not
as code on the side. New to ad tech? Read the [Ad tech 101](docs/domain/ad-tech-101.md), then
[ARCHITECTURE.md](ARCHITECTURE.md), then the [ADRs](docs/adr/README.md).

## Documentation map

| Doc | What's in it |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Design: services, state ownership, flows, failure policy, latency budgets, data layout, stack |
| [ROADMAP.md](ROADMAP.md) | Order, scope and status of work; entry IDs |
| [Constitution](.specify/memory/constitution.md) | Rules and gates every spec, plan and change is checked against |
| [docs/capabilities.md](docs/capabilities.md) | Features, targets, capacity estimates, limits and the living list of open risks |
| [docs/adswizz-gap-map.md](docs/adswizz-gap-map.md) | How open-sirius compares with AdsWizz, and which roadmap entry covers each capability |
| [docs/patterns-map.md](docs/patterns-map.md) | Software, system and architecture patterns, mapped to where each lives in the repo |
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

## License

open-sirius is licensed under the [Apache License, Version 2.0](LICENSE). You may use, modify and
distribute it, including in commercial and closed-source products, as long as you keep the
license and [NOTICE](NOTICE) and state your changes. The license also grants a patent license
from every contributor. Contributions are accepted under the same license.

---

open-sirius is an independent open-source project. It is not affiliated with, endorsed by or
sponsored by SiriusXM, AdsWizz or Pandora; their names are used only to describe what the project
is modeled on.
