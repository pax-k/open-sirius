# Architecture decision records

Short records of significant decisions: the context, what we chose, what we rejected, and what follows from it. The overall design is in [ARCHITECTURE.md](../../ARCHITECTURE.md).

| # | Decision | Status |
|---|---|---|
| [0001](0001-bun-monorepo-with-pure-core.md) | Bun monorepo, with ad logic in pure packages | Accepted |
| [0002](0002-snapshots-in-object-storage.md) | Decision snapshots stored in MinIO with a pointer, not sent through Kafka | Accepted |
| [0003](0003-count-at-impression-with-budget-leases.md) | Count spend and caps from impressions; budget leases with a stated overspend bound | Accepted |
| [0004](0004-postgres-outbox-and-job-table.md) | Postgres outbox poller and job table instead of Redpanda Connect and Temporal | Accepted |
| [0005](0005-genai-in-control-plane-only.md) | GenAI only in the control plane, with propose-then-verify | Accepted |
| [0006](0006-event-keying-and-dedupe.md) | Kafka topics keyed by `event_id`, with two layers of dedupe | Accepted; Layer 2 sort key and billing sentence superseded by 0009 |
| [0007](0007-bun-hono-react-tanstack.md) | Bun, Hono, TypeScript and React with TanStack; Better-T-Stack conventions without its CLI | Accepted |
| [0008](0008-spec-driven-development.md) | Spec-driven development with GitHub Spec Kit: constitution, roadmap, living specs | Accepted |
| [0009](0009-billing-from-deduplicated-events.md) | Billing recomputes each closed day from deduplicated clean events, not from incremental rollups | Accepted (supersedes part of 0006) |
| [0010](0010-money-as-integer-micros.md) | Money as integer micros, one currency per account, converted only at the OpenRTB boundary | Accepted |
| [0011](0011-better-auth-for-control-plane.md) | Better Auth for control-plane sign-in, hosted by the console; organizations are advertiser accounts | Accepted |
| [0012](0012-signoz-for-observability.md) | SigNoz for traces, metrics, logs and exceptions; agents read it through its MCP server | Accepted |

## Pending decisions

Decisions the roadmap already requires. When work reaches the trigger, stop and record the decision first: an ADR, or the plan named in the last column.

| Decision | Trigger | Recorded in | Default until then |
|---|---|---|---|
| Kafka client under Bun: native client or the Pandaproxy HTTP fallback | [R0.2](../../ROADMAP.md#r0-foundations) | ADR, only if Pandaproxy wins | `@confluentinc/kafka-javascript` ([capabilities Open risks](../capabilities.md#open-risks)) |
| Console-to-service routing: proxy `/api/<service>` through the console's `Bun.serve` routes, or call services directly with CORS | [R0.8](../../ROADMAP.md#r0-foundations) | R0.8's plan, then ARCHITECTURE.md | Proxy with the session cookie forwarded ([0011](0011-better-auth-for-control-plane.md)) |
| Decision priority between direct-sold, programmatic and house line items | [R1.5](../../ROADMAP.md#m1-direct-sold-loop), [R3.1](../../ROADMAP.md#m3-programmatic) | Confirmed in those plans | [ARCHITECTURE.md Decision priority](../../ARCHITECTURE.md#decision-priority) |
| Billing-day key: which instant assigns an event to an account's day, and the partition time zone | [R2.5](../../ROADMAP.md#m2-delivery-control) | R2.5's plan, or an ADR if it changes [0009](0009-billing-from-deduplicated-events.md) | Default in [ARCHITECTURE.md: Data](../../ARCHITECTURE.md#data): UTC partitions by token issue day; the billing day is the issue time in the account's time zone. R2.5 confirms or changes it |
| Podcast attribution: how a download maps to a line item and an `event_id`, which timestamp sets its partition and billing day, the maximum log delay, and how late log impressions reach billing | [R4.4](../../ROADMAP.md#m4-audio-delivery) | ADR (supersedes parts of 0009) | None; `log-ingest` stays a mock |
| Where onboarded records land: topic, key, consumer, and the State and Kafka topic rows | [R5.4](../../ROADMAP.md#m5-onboarding-with-ai) | R5.4's plan, or an ADR | Imported delivery counts never feed spend, caps or billing |
| Podcast ad insertion at download time | [R7.1](../../ROADMAP.md#m7-podcast-monetization) | ADR | Not designed |
| Rate-based SIVT (per listener or IP), with shared counters | [R9.5](../../ROADMAP.md#m9-data-identity-and-measurement) | ADR | GIVT only ([R1.8](../../ROADMAP.md#m1-direct-sold-loop)) |
| Multi-tenant isolation beyond advertiser accounts and publishers | [R11.7](../../ROADMAP.md#m11-yield-money-and-enterprise) | ADR | Tenant = advertiser account ([glossary](../domain/glossary.md)) |

## Writing a new one

1. Copy [template.md](template.md): a Status/Date header, then Context, Decision, Alternatives considered, Consequences.
2. Number it next in sequence, and keep it to one page.
3. Never edit an accepted decision to reverse it. Write a new record that supersedes it, and set the old one's status to "Superseded by NNNN".
4. When a new record replaces only part of an old one, set the old status to "Accepted; <part> superseded by NNNN", and give the new record "Supersedes: <part> of NNNN".
5. Facts that later records change are added to an accepted record only as a status note or a "Later notes" line, never by rewriting its decision.
6. Add a row to the index above, and remove the matching row from Pending decisions.
