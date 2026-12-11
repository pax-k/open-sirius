# 0004. Postgres outbox poller and job table instead of Redpanda Connect and Temporal

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Two needs:
- **Reliable change publishing.** Campaign changes must reach `snapshot-builder` without dual-write bugs, such as the database commit succeeding and the publish failing.
- **Durable background work.** Onboarding backfills, the daily billing close and media transcoding must survive restarts and retry on failure.

The first design used Redpanda Connect for the outbox and Temporal for workflows. Both are good tools, but they are two more engines to run, learn and debug before M1 even works.

## Decision

- **Outbox:** `campaign-api` writes each change and an outbox row in the same Postgres transaction. `snapshot-builder` polls the outbox with `SELECT … FOR UPDATE SKIP LOCKED`, processes the batch and marks it done. The poller lives in `packages/db`.
- **Jobs:** a Postgres job table with the same `SKIP LOCKED` pattern, plus attempts, backoff, a visibility timeout and a dead state. Used by `onboarding`, `billing` and `media-worker`.
- Inngest is the alternative if the job table gets too limited.

## Alternatives considered

| Option | Why not now |
|---|---|
| Redpanda Connect for the outbox | One more engine; the outbox volume is small, so a poller is enough |
| Debezium change data capture | Heavier still; worth it only for many tables or very high change rates |
| Temporal for workflows | Strong, but significant to operate. M1–M4 jobs are simple retries, not long multi-step workflows |

## Consequences

- **Easier:** Postgres is the only dependency; jobs and outbox rows can be inspected with SQL.
- **Harder:** we own the retry and backoff code, which must be tested.
- **Limit:** Postgres polling suits hundreds of jobs per second, not tens of thousands. That's far above what the control plane needs.
- **Revisit** in M5 ([R5.4](../../ROADMAP.md#m5-onboarding-with-ai)) if onboarding becomes long-running, multi-step workflows with human approval gates. Temporal or Inngest would then pay for itself.
