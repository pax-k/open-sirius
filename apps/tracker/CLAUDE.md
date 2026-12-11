# tracker: agent notes

Hot-path app: beacon intake that checks the signed token, produces to `beacons.raw` and replies 204 after the Kafka ack. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Per request it touches Kafka only: no Postgres, ClickHouse, Valkey or LLM calls. Budget: p99 < 30 ms including the Kafka ack ([latency budgets](../../ARCHITECTURE.md#latency-budgets), [constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- Reply 204 only after the `acks=all` ack. When Kafka is down, reply 503 so the caller retries; dedupe in `stream-workers` absorbs the duplicates ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- It produces client and SSAI beacons to `beacons.raw`, keyed by `event_id`; `log-ingest` is the other producer of that topic. It does no dedupe, filtering or counting ([Kafka topics](../../ARCHITECTURE.md#kafka-topics), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- The token format lives in `packages/events` and the beacon URL parameters (`b`, `tk`) in `packages/schema` (R0.6); import them ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Forwarded listener IP and user agent are trusted only from SSAI callers listed in its config (R4.3); from anyone else they are ignored ([flow 3](../../ARCHITECTURE.md#3-events)).

## Working on it

- Roadmap: R1.7, R4.3 ([ROADMAP.md](../../ROADMAP.md)); the token itself is R0.6. Markers: `grep -rn "MOCK(" apps/tracker/src`.
- Tests: `bun test apps/tracker`. Unit tests call `app.request(...)`; Kafka-down behaviour (503) is an integration test against Compose ([testing](../../docs/testing.md#integration-tests)).
- R1.7 fixes the response codes (400 malformed or unknown `b`, 403 bad signature, 410 expired); see its roadmap row before changing them.
