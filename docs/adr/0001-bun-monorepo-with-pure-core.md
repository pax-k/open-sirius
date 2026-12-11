# 0001. Bun monorepo, with ad logic in pure packages

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

open-sirius has about 15 deployable services and 17 shared libraries. They share schemas, OpenRTB and VAST types, and decision logic. We want one place to change a schema and see every service that breaks, and fast local development.

Bun gives us an HTTP server, Postgres and Redis clients, a test runner, a bundler and single-binary builds in one tool. The open question is whether a JavaScript runtime can meet the hot path's tail latency (p99 under 15 ms) at high request rates. Garbage-collection pauses and a single event loop are real risks.

## Decision

- One Bun workspace: `apps/*` are deployable processes, `packages/*` are libraries.
- Apps may import packages; packages never import apps.
- Core ad logic lives in **pure packages** (`decisioning`, `pacing`, `identity`) that do no I/O and import nothing with side effects. They take data in and return decisions out.
- Use Bun's built-in APIs (`Bun.serve`, `Bun.sql`, `Bun.redis`, `bun test`) instead of Node.js libraries, per `CLAUDE.md`.
- Each app ships as a `bun build --compile` binary in a distroless image.
- Stack details: see [ADR 0007](0007-bun-hono-react-tanstack.md).

## Alternatives considered

| Option | Why not |
|---|---|
| Polyrepo, one repo per service | Shared schema changes become multi-repo releases; too slow for a small team |
| Java / Spring or Go everywhere | Better proven for hot paths, but slower to iterate on and further from the team's TypeScript strengths. Still the fallback for one service |
| Node.js with pnpm and Turborepo | Works, but more tools to wire together for the same result |

## Consequences

- **Easier:** one install, one test command, atomic changes across schema and services, millisecond unit tests for the pure packages.
- **Harder:** Bun is younger than Node.js. The Kafka client, Valkey Cluster support and bundling the React console with Bun's HTML imports (no Vite) need to be verified early (see [capabilities](../capabilities.md#open-risks)).
- **Escape hatch:** if `ad-server` misses its latency target, port that one service to Go, Rust or Java. Because the logic is in pure packages with golden test fixtures, the port is a translation checked against the same fixtures, not a redesign.
