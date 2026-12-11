# Specs

One folder per [ROADMAP.md](../ROADMAP.md) entry, made with Spec Kit (`/speckit-specify` →
`/speckit-plan` → `/speckit-tasks` → `/speckit-analyze`). Spec numbers follow roadmap order, so an
entry keeps its number even when it is specified out of order.

## Status

| Spec | Entry | State |
|---|---|---|
| [001-test-and-ci-harness](001-test-and-ci-harness/spec.md) | R0.1 | Specified, planned, tasked; analyze clean (no CRITICAL/HIGH) |
| [002-kafka-client-under-bun](002-kafka-client-under-bun/spec.md) | R0.2 | Specified, planned, tasked; analyze clean |
| [003-postgres-foundation](003-postgres-foundation/spec.md) | R0.3 | Specified, planned, tasked; analyze clean |
| [007-observability-baseline](007-observability-baseline/spec.md) | R0.7 | Specified, planned, tasked; analyze clean |
| [004-job-table](004-job-table/spec.md) | R0.4 | Partial: spec and plan drafted, run stopped before tasks and analyze |
| [005-store-clients-and-readiness](005-store-clients-and-readiness/spec.md) | R0.5 | Partial: spec and plan drafted, run stopped before tasks and analyze |
| [006-event-schemas-tracking-token](006-event-schemas-tracking-token/spec.md) | R0.6 | Partial: spec and plan drafted, run stopped before tasks and analyze |
| [008-control-plane-sign-in](008-control-plane-sign-in/spec.md) | R0.8 | Partial: spec and plan drafted, run stopped before tasks and analyze |

The partial ones need `/speckit-plan` re-run where incomplete, then `/speckit-tasks` and
`/speckit-analyze`. Not specified yet: every M1–M5 entry (009–041, numbered in roadmap order). Nothing is implemented.

## Open decisions for the owner

Each spec took a conservative default where a choice belonged to the owner. Details are in each
spec's "Open decisions for owner" section.

- **R0.1:** pin Bun 1.4.5 through `packageManager`; a local version mismatch fails tests; required
  checks are `typecheck`, `unit`, `roadmap-graph`, `clean-install` and `integration` (branch
  protection is set by hand); no automatic fixture update; pin the last MinIO community image tag
  (upstream stopped publishing them, to be confirmed); CI on Linux only.
- **R0.2:** no ADR if the native Kafka client wins; a native library beside the compiled binary is
  acceptable; if both clients fail, stop and ask; a handler failure stops the consumer (R1.8 owns
  retries and the DLQ); spike threshold 10 ms p99 per acknowledgment with 50 senders.
- **R0.3:** Drizzle's stable 0.45 line, not 1.0 RC; migrations run only through `bun run db:migrate`,
  never on app start; no dead state or purge for outbox rows yet; no strict commit ordering.
- **R0.7:** the live-SigNoz suite runs locally (`bun run test:obs`), not in CI; the access log
  follows trace sampling (plus every 5xx); alerts notify nowhere yet; deployed sampling 1%.

## Changes the specs ask for in shared docs

Each is a task in the spec's tasks.md, applied when the entry is implemented, unless marked "now".

- **Now (constitution VI gaps):** ARCHITECTURE.md failure-policy rows for "Kafka to consumers" (R0.2)
  and "SigNoz / OTLP collector down" (R0.7).
- **Constitution wording:** III says a "writing service"; R0.3 makes the `db:migrate` tool the single
  writer of migration history. The Development Workflow says Compose tests run under
  `test:integration`; R0.7 adds `test:obs` for live-SigNoz tests.
- **Roadmap scope:** no entry creates the product Kafka topics. Proposed for R0.6: declare every
  topic and create them idempotently, with broker auto-creation off.
- **`packages/deadline`:** R0.7's `tracedFetch` uses it, so its known bugs (an expired deadline gets
  a fresh budget; half-open lets every caller through) should be fixed in R0.7 or earlier.
- **Repo-wide check:** fail if production code imports any `/testing` export (R0.3 suggests one).
