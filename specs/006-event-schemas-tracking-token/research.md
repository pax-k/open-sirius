# Research: Event schemas and tracking token (R0.6)

Each section: decision, rationale, alternatives. "Verify in implementation" marks a fact the
implementation run checks against the pinned versions before relying on it; each has a stated fallback.

## R1. Runtime schemas and JSON Schema export

- **Decision:** Zod 4 (`zod` from the root catalog, `^4.6.7`) in `packages/schema`. Each contract is a
  `const` schema with a type of the same name inferred from it (`export const Campaign = z.object(…);
  export type Campaign = z.infer<typeof Campaign>`), so `import type { Campaign }` keeps working in
  `decisioning`, `testkit`, `openrtb`, `api` and `events` (FR-002). JSON Schema comes from Zod's built-in
  `z.toJSONSchema(schema, { target: "draft-07" })` in its default output mode, which emits a closed
  content model (`additionalProperties: false`; checked against the installed `zod@4.6.7` while
  planning). The generated documents are committed under `packages/schema/json-schema/<name>.json` and a
  unit test fails when the committed copy differs from the generated one (FR-005), so every shape change
  is a reviewed diff.
- **Rationale:** ARCHITECTURE.md [Data](../../ARCHITECTURE.md#data) names Zod as the single source with
  JSON Schema generated from it; `packages/api` already validates with Zod through
  `@hono/zod-validator`. Draft-07 is the most widely supported draft among schema registries and JSON
  Schema validators. The closed model pairs with backward-transitive compatibility (R2).
- **Alternatives:** `zod-to-json-schema` (unneeded with Zod 4); hand-written JSON Schema as the source
  (two sources); TypeBox (second validation library next to Zod in `packages/api`); draft 2020-12
  (Zod's default; registry support less certain).

## R2. Value framing, subjects and compatibility

- **Decision:** values use the schema registry's standard wire format: byte `0x00`, the schema ID as a
  4-byte big-endian unsigned integer, then the UTF-8 JSON document. Subjects follow the topic-name
  strategy: `beacons.raw-value`, `beacons.clean-value`. Keys are plain UTF-8 strings without a schema.
  Every subject's compatibility level is `BACKWARD_TRANSITIVE`, set by provisioning.
- **Rationale:** the roadmap asks for "schema-registry framing"; the standard prefix is what Redpanda
  Console and every registry-aware client (Java, Go, Rust, Python) decode, which keeps a port of any
  service possible (ADR 0001). With closed schemas, adding an optional field is backward compatible
  under JSON Schema's compatibility rules; full compatibility would reject it (a closed old reader
  can't accept a new field), and an open model makes adding properties backward-incompatible.
  Consumers are deployed before producers when a field is added; Zod's default `z.object` strips
  unknown keys, so an old consumer also tolerates new fields at run time.
- **Consequence for R1.9:** ClickHouse has no JSON format that understands the 5-byte prefix. R1.9's
  Kafka engine table reads the value with format `RawBLOB` (one `String` column) and its materialized
  view parses `substring(value, 6)` (recorded as an open decision; the alternative is a header-based
  schema ID).
- **Verify in implementation:** the pinned Redpanda (R0.1) accepts `schemaType: "JSON"` with a draft-07
  document, and enforces `BACKWARD_TRANSITIVE` for JSON subjects (register a compatible and an
  incompatible version in the integration test, T034). If it accepts JSON but does not enforce
  compatibility, the committed-snapshot test plus a repo-side additive-only check
  (`json-schema.compat.test.ts`, T035 fallback) is the gate, and docs/capabilities.md gets an open-risk
  row.
- **Alternatives:** schema ID in a record header with plain JSON values (ClickHouse-friendly, but
  non-standard); no framing (registry only as documentation; consumers can't tell versions apart);
  Protobuf now (ARCHITECTURE.md keeps it for "if throughput demands it").

## R3. Token format and cryptography

- **Decision:** `v1.<kid>.<claims>.<mac>`:
  - `v1`: format version.
  - `kid`: key ID, 1–16 characters of `[A-Za-z0-9_-]`.
  - `claims`: base64url (no padding) of the UTF-8 JSON of the claims object (contracts/tracking-token.md).
  - `mac`: base64url of the full 32-byte HMAC-SHA256 over the ASCII string `v1.<kid>.<claims>`.
  - Verification order: length ≤ 2,048 and alphabet `[A-Za-z0-9_.-]` (else `malformed`) → four parts,
    known version (else `malformed`) → key by `kid` (else `unknown-key`) → constant-time MAC compare with
    `timingSafeEqual` on equal-length buffers (else `bad-signature`) → decode and validate claims (else
    `malformed`) → time checks (`not-yet-valid`, `expired`). The MAC is checked before claims are
    parsed, so unauthenticated JSON is never parsed.
  - Crypto through `node:crypto` (`createHmac`, `timingSafeEqual`), which Bun implements natively.
- **Rationale:** a key ID in clear text lets the verifier pick the key without parsing the claims; a
  version lets the format evolve. Full-length tags avoid a truncation argument; the token stays near 500
  characters (UUIDv7 event ID, five IDs of up to 64 characters, a listener ID, three numbers), under the
  2,048-character `tk` limit with room for an optional `burl`.
- **Alternatives:** see R9 (Design It Twice). `Bun.CryptoHasher` with an HMAC key would also work;
  `node:crypto` is kept because the current code uses it and `timingSafeEqual` comes from the same
  module.

## R4. Maximum age, clock skew and keys

- **Decision:** claims carry `issuedAt` (integer ms since epoch) and `maxAgeSeconds` (integer,
  1–21,600). Contract constants in `packages/events`: `TOKEN_DEFAULT_MAX_AGE_SECONDS = 3_600`,
  `TOKEN_MAX_AGE_LIMIT_SECONDS = 21_600`, `TOKEN_CLOCK_SKEW_MS = 30_000`. Expired iff
  `now > issuedAt + maxAgeSeconds × 1000`; not yet valid iff `issuedAt > now + TOKEN_CLOCK_SKEW_MS`.
  Keys: `EVENT_SIGNING_KEYS="kid=secret,kid=secret"` (first = active), parsed by
  `parseSigningKeys()`; secrets ≥ 32 characters; replaces `EVENT_SIGNING_SECRET` in `.env.example` and
  docs/development.md (dev value `dev=dev-only-change-me-0000000000000000`).
- **Rationale:** ADR 0009 needs a maximum age so the billing day can close; ADR 0003's overspend bound
  needs it to bound ads in flight. A per-token age lets `ad-server` use a shorter age where it knows
  play is imminent, while the limit caps what any token can claim. R2.5's grace period must be at least
  `TOKEN_MAX_AGE_LIMIT_SECONDS` plus the skew (passed on to R2.5 in the return report).
- **Alternatives:** one global age in `tracker` config only (the roadmap asks for the age in the
  token); seconds for `issuedAt` (ms matches `Date.now()` and ClickHouse `DateTime64(3)`); a single
  secret (no rotation without rejecting in-flight tokens).

## R5. Event IDs

- **Decision:** `newEventId()` returns `Bun.randomUUIDv7()` (lowercase, time-ordered). The schema rule
  `EventId` accepts 1–64 characters of `[A-Za-z0-9._:-]`, so R4.4 can define podcast IDs without a
  schema change. `Id` (entity IDs) uses the same rule.
- **Rationale:** time-ordered IDs keep ClickHouse's `(tenant, line_item, event_id, beacon_type)` sort key
  inserts local; randomness stays 74 bits, enough for uniqueness at platform scale.
- **Alternatives:** UUIDv4 (today; random insert order); ULID (extra dependency); a counter per instance
  (collisions across instances).

## R6. Topic declarations

- **Decision:** (key / partitions / retention / cleanup / dead-letter topic)
  - `beacons.raw`: `eventId` / 12 / 7 d / delete / `dlq.beacons.raw`.
  - `beacons.clean`: `eventId` / 12 / 7 d / delete / none (ClickHouse's Kafka engine is its consumer and
    can't write one).
  - `auctions`: `requestId` / 6 / 3 d / delete / none (consumer is ClickHouse); no value schema until
    R3.3.
  - `dlq.beacons.raw`: original key / 3 / 30 d / delete / none.
  - Replication factor from the caller (`KAFKA_REPLICATION_FACTOR`, required; `.env.example` sets 1);
    `min.insync.replicas` = 2 when the factor is ≥ 3, else 1.
- **Rationale:** 12 divides evenly among 1, 2, 3, 4, 6 and 12 consumers; partition counts are fixed for
  good because a change moves keys between partitions (ADR 0006 locality). Retention covers the failure
  policy's "nothing is lost because Kafka retains the events" for a multi-day ClickHouse outage and a
  dead-letter replay window for ops. Delete cleanup is mandatory: one `event_id` key carries several
  beacon types, and compaction would keep only the last.
- **Alternatives:** per-environment partition counts (key-to-partition mapping would differ between
  environments, making tests and incidents harder to reason about); `dlq.<topic>` created lazily by
  consumers (auto-creation is off, and it would make consumers writers of topic config).

## R7. Provisioning

- **Decision:** `provisionKafka(options)` in `@open-sirius/events/kafka` (the only entry that loads the
  Kafka client), run by `packages/events/scripts/kafka-provision.ts` through the root script
  `bun run kafka:provision`, and chained after the Compose wait in `bun run infra:up`. Steps, each
  idempotent: (1) check `auto_create_topics_enabled` is `false` via the Redpanda Admin API
  (`GET $REDPANDA_ADMIN_URL/v1/cluster_config`), else fail; (2) list topics; create missing declared
  topics with their partitions, replication factor and configs (`cleanup.policy`, `retention.ms`,
  `min.insync.replicas`), waiting until metadata shows every partition; (3) for existing declared
  topics, fail on a partition-count difference, and bring `retention.ms`, `cleanup.policy` and
  `min.insync.replicas` to the declared values; (4) for each typed topic, `POST
  /subjects/<subject>/versions` with the JSON Schema (`schemaType: "JSON"`; the registry returns the
  existing ID when the schema is already registered), then `PUT /config/<subject>` with
  `BACKWARD_TRANSITIVE`; (5) print a change report; exit 1 on any failure. Undeclared topics on the
  broker are listed as a warning and never deleted. Every call has a time limit (10 s per broker admin
  call, 5 s per registry call).
- **Verify in implementation:** whether `@confluentinc/kafka-javascript`'s admin client supports
  `createTopics` with `configEntries`, `describeConfigs` and `alterConfigs` (or incremental alter) for
  topics. Fallback if describe/alter is missing: create with configs, and for an existing topic report
  any difference it can read as drift and fail with the `rpk topic alter-config` command to run;
  record the gap in research.md. Whether `--set redpanda.auto_create_topics_enabled=false` on
  `redpanda start` takes effect with `--mode dev-container`; fallback: a `.bootstrap.yaml` mounted into
  the container.
- **Rationale:** declarations stay in one place (TypeScript in `packages/events`), not copied into
  Compose YAML; one tool is the single writer of topic config and subjects (constitution III).
- **Alternatives:** a Compose one-shot `rpk` container (declarations duplicated in YAML); apps creating
  their topics at start-up (many writers, races, and apps would need admin rights); auto-registering
  schemas from producers (unreviewed schemas reach the registry).

## R8. Broker auto-creation off

- **Decision:** `infra/compose/docker-compose.yml` adds `--set redpanda.auto_create_topics_enabled=false`
  to the `redpanda` command; R0.1's Compose unit check gains an assertion for it; provisioning refuses
  to run when the setting is on (R7 step 1); an integration test produces to an undeclared name and
  checks the topic list is unchanged (SC-005). New variable `REDPANDA_ADMIN_URL=http://localhost:9644`
  (the admin port is already published).
- **Rationale:** R0.2 left this to "the entry that first provisions product topics". The client already
  sets `allow.auto.create.topics=false`; the broker setting also covers tools and foreign clients.
- **Alternatives:** rely on the client setting only (a misconfigured tool can still create topics).

## R9. Design It Twice: the tracking token (home `packages/events`)

Requirement: callers `ad-server` (signs per decision, R1.5) and `tracker` (verifies per beacon, R1.7);
invariants: tamper-proof, bounded age, rotation, no I/O, no throw, URL-safe, portable. Hidden decisions:
encoding, MAC, key lookup, time rules.

| Design | Surface | Hides | Errors | Testability | Trade-off |
|---|---|---|---|---|---|
| A. JWT (HS256) via a library or hand-rolled | `sign(claims, key)`, `verify(token, keys)` | Header/claims/MAC | Library exceptions mapped to reasons | Many tools read JWTs | Larger (header JSON, base64 claims with standard names); `alg` header invites algorithm-confusion bugs; a library dependency for ~40 lines |
| B. Versioned compact token `v1.kid.claims.mac` with signer/verifier objects built once from keys | `createTokenSigner({ keyId, secret })` → `sign(claims)`; `createTokenVerifier({ keys })` → `verify(token, now)` returning a result union | Encoding, MAC, key lookup, time rules, limits | Result union with five reasons, never throws; construction throws on bad keys | Pure given keys and `now`; test vectors | Custom format, but specified with vectors; smallest surface |
| C. Positional binary claims (fixed field order, varints), base64url | Same as B | Plus binary layout | Same as B | Vectors needed even more | ~40% shorter, but every field change is a format version; hard to debug from logs |
| D. Free functions over a key ring (today's shape extended) | `signTracking(ctx, key)`, `verifyTracking(token, keys, now)` | Same as B | Same as B | Same | Secrets checked on every call (or not at all); keys re-parsed per request |

**Choice: B.** It hides the most behind two objects whose construction is where secrets are checked
(start-up, not per request), returns a typed outcome R1.7 maps straight to 400/403/410, and keeps the
token readable in logs. A loses on size and the `alg` foot-gun; C on debuggability and evolution for a
size gain the 2,048 limit doesn't need; D re-validates keys per call.

## R10. Design It Twice: typed topics, encoding and dead letters (home `packages/events`)

Requirement: callers `tracker`, `log-ingest` (produce `beacons.raw`), `stream-workers` (consume
`beacons.raw`, produce `beacons.clean` and `dlq.beacons.raw`), `rtb-gateway` (R3.3), provisioning;
invariants: key from the value (never line item), validated before encoding, standard framing, consumers
need no registry, DLQ keeps original key and bytes. Hidden decisions: key derivation, framing, schema-ID
lookup, validation.

| Design | Surface | Hides | Errors | Testability | Trade-off |
|---|---|---|---|---|---|
| A. Declarations + free codec functions; caller builds the `ProduceRecord` | `TOPICS`, `encodeValue`, `decodeValue`, `keyOf` | Framing only | Throws on encode | Pure | Caller can pass a wrong key or a stale schema ID; key rule enforced by convention |
| B. Declarations + `createTopicProducer({ producer, registry, topics })` with `send(topic, value)`, plus pure `decodeMessage(topic, message)` and `toDeadLetter(message, failure)` | 3 functions + declarations | Key derivation, validation, framing, schema-ID lookup and caching | `DeliveryError("rejected")` for invalid values (R0.2's type), decode result union | Producer testable with `InMemoryBus` and an in-memory registry; decode and DLQ pure | One more object to wire at start-up |
| C. Per-topic generated functions (`produceBeaconRaw(producer, event)`) | One function per topic and direction | Same as B | Same as B | Same | Surface grows with each topic; R3.3 and R5.4 add code, not data |
| D. Typed consumer wrapper that decodes and dead-letters on its own | Wraps `Consumer` | Also DLQ routing | Hidden routing | Needs a bus | Takes R1.8's DLQ policy decision away from it (FR-031) |

**Choice: B.** The key is derived from the value inside the module, so "never key by line item" is
enforced by construction (constitution II); schema IDs are resolved once at start-up; consumers decode
with a pure function and keep their DLQ policy (R1.8). A leaves key and ID to every caller; C grows
linearly with topics; D decides R1.8's policy.

## R11. Design It Twice: event payload schemas (home `packages/schema`)

Requirement: one beacon event shape for `tracker`, `log-ingest`, `stream-workers`, ClickHouse (R1.9) and
billing (R2.5); JSON Schema for the registry; static types for TypeScript.

| Design | Hides | Trade-off |
|---|---|---|
| A. One flat `BeaconEvent` for both beacon topics, closed schema, optional fields only where a source may lack them (`burl`) | Field rules | Simple; `beacons.clean` gets additive fields later if R1.8 needs them (backward-compatible) |
| B. Envelope + body (`{ meta: { schemaVersion, producedAt }, body }`) | Versioning in-band | Duplicates the registry's version; ClickHouse must unwrap |
| C. Discriminated union by `source` (`client`, `ssai`, `podcast-log`) with per-source fields | Source differences | Premature: R4.3 and R4.4 haven't decided their differences; a union is harder to evolve in JSON Schema |

**Choice: A.** The registry framing already carries the version (B duplicates it), and C guesses at
R4.3/R4.4. Separate subjects per topic still let `beacons.clean` evolve on its own.

## R12. Design It Twice: beacon URL parameters (home `packages/schema`)

| Design | Surface | Trade-off |
|---|---|---|
| A. Zod object for `{ b, tk }` only; callers build URLs by hand | 1 schema | Two hand-built URL formats (ad-server, sim) can drift |
| B. `BEACON_PATH`, `beaconUrl(base, b, tk)` and `parseBeaconQuery(params)` returning a result union, backed by the Zod rules | 2 functions + constants | One rule both ways; R1.7's 400 cases come straight from the result |
| C. Signed URL including `b` in the token | Token per beacon type | Seven signatures per decision instead of one; bigger VAST; no billing benefit (spend comes from impressions, dedupe covers repeats) |

**Choice: B.**

## R13. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow | Down | Where stated |
|---|---|---|---|
| Schema registry, at typed-producer start-up | Each lookup times out at 2 s; retried with backoff (1 s doubling to 30 s) | `isReady()` false until every subject resolves; R1.7 keeps `/readyz` false (no 503 storm, the load balancer holds traffic) | spec.md Edge Cases; **new failure-policy row** proposed for ARCHITECTURE.md ("Schema registry") |
| Schema registry, after start-up | none | none: IDs are cached for the process lifetime; decoding never calls it | same |
| Schema registry, during provisioning | 5 s per call | exit 1 naming the registry; rerun is safe | quickstart.md |
| Redpanda broker / Admin API, during provisioning | 10 s per admin call | exit 1 naming the broker; partial creation is completed on rerun | quickstart.md |
| Token signing keys (env) | n/a | missing or short secret: signer/verifier construction throws at start-up | contracts/tracking-token.md |

Nothing here is called per request. The per-request functions (token sign/verify, beacon URL parse,
encode, decode) are in-memory only.

## R14. Latency budget (Principle I)

No per-request code is wired in this entry, and no budget changes: **no change to the beacon budget
(p99 < 30 ms incl. the Kafka ack) or the direct-sold budget (p99 < 15 ms)**. The functions R1.5 and R1.7
will call per request are pure and measured in advance by `packages/events/scripts/token-bench.ts`
(manual, results recorded in this file by T040): verify + `parseBeaconQuery` + encode ≤ 0.25 ms p99;
sign ≤ 0.1 ms p99 (SC-002), over 100,000 iterations after warm-up. Spans are not required before R0.7;
R1.5 and R1.7 add theirs and prove their p99 with R0.7's histograms.

## R15. `packages/api` inputs

- **Decision:** `createCampaignInput = Campaign.pick({ advertiserId, name, timezone, startsAt, endsAt })`
  with `timezone` defaulting to `"UTC"`. `Campaign.timezone` uses the `TimeZone` rule (an IANA name
  accepted by `Intl.DateTimeFormat`); `startsAt`/`endsAt` use `Timestamp` (ISO 8601 with `Z` or an
  offset). `deliveryQuery` stays in `packages/api` using `IsoDate` (`YYYY-MM-DD`) from schema;
  `proposeInput` stays as is (R5.1 owns it). `DeliveryRow.spendMicros` is typed `Micros`.
- **Rationale:** constitution V: control-plane HTTP API contracts live in `packages/api`; entity rules
  live in `packages/schema`. The existing `campaign-api` tests' bodies (`…T00:00:00Z`) stay valid.

## R16. Package wiring

- `packages/schema/package.json`: add `zod: catalog:`; description updated. Stays pure.
- `packages/events/package.json`: add `zod: catalog:`; exports unchanged from R0.2 (`.`, `./kafka`,
  `./testing`). The main entry gains `topics.ts`, `codec.ts`, `topic-producer.ts`, `dead-letter.ts`,
  `registry.ts` (HTTP client over `fetch`), `token.ts`; still no Kafka library in it (R0.2's entry-point
  test keeps passing). `InMemorySchemaRegistry` goes in `./testing`.
- Root `package.json`: `kafka:provision` script; `infra:up` chains it.
