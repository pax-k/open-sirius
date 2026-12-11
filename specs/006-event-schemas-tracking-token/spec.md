# Feature Specification: Event schemas and tracking token

**Feature Branch**: `006-event-schemas-tracking-token`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.6: Event schemas and tracking token. One source for event shapes and the signed token. In: event payloads in `packages/schema` (Zod), JSON Schema export to the Redpanda registry, `packages/api` inputs moved onto it; topic names and keys in `packages/events`; the token format there with `event_id`, issue time and maximum age; the beacon URL parameters (`b`, `tk`) in `packages/schema`"

**Scope addition (orchestrator, recorded here):** no roadmap entry creates the product Kafka topics. R0.6
owns the topic declarations (`packages/events` is their contract home, constitution V), so it also
declares every topic (partitions, retention, cleanup) and adds an idempotent topic-creation step for
local Compose and CI, with broker auto-creation turned off. The matching ROADMAP.md row change is
proposed, not made, by this feature.

## Context

Every billable fact in open-sirius starts as a tracking URL that `ad-server` puts in VAST and ends as a
clean impression counted by `stream-workers` and ClickHouse (ARCHITECTURE.md
[Events](../../ARCHITECTURE.md#3-events)). Today the shapes along that path are plain TypeScript types
with no runtime validation (`MOCK(R0.6)` in `packages/schema`), the signed token has no maximum age
(`MOCK(R0.6)` in `packages/events`), topic names sit in the wrong package (`TOPICS` in
`packages/schema`), nothing creates topics, and the broker silently creates any topic a client names.

R0.2 (specs/002-kafka-client-under-bun) gives a byte-level producer and consumer in `packages/events`.
This entry adds, on top of it and without changing it: one validated schema per event payload, the
encoding and schema-registry framing of each value, typed topics that derive the key from the value, a
declared and provisioned topic set, the signed tracking token with `event_id`, issue time and maximum
age, and the beacon URL parameters. It wires no app: `ad-server` signs tokens in R1.5, `tracker`
verifies them and produces in R1.7, `stream-workers` consumes in R1.8.

The people served are the contributors and coding agents building R1.1, R1.5, R1.7, R1.8, R1.9, R3.3
and R4.4, and the owner, who needs every beacon to be attributable, tamper-proof and bounded in age so
billing and the overspend bound hold (ADR 0003, ADR 0006, ADR 0009).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A beacon proves where it came from and how old it is (Priority: P1)

`ad-server` (R1.5) signs one tracking token per ad decision and puts it in every tracking URL of that
ad. `tracker` (R1.7) receives a beacon and, without any I/O, learns either the decision's facts (event
ID, advertiser account, line item, creative, zone, listener, price, issue time, maximum age) or exactly
why the token is unacceptable: malformed, signed with an unknown key, tampered, expired, or issued in
the future.

**Why this priority**: Billing, spend and the overspend bound depend on tokens that can't be forged and
can't be replayed after their maximum age (ADR 0009, ARCHITECTURE.md
[Budget leases](../../ARCHITECTURE.md#budget-leases)).

**Independent Test**: Sign a token with a known key and fixed clock, verify it at several clock
readings and after single-character changes, and compare outcomes with the published test vectors.

**Acceptance Scenarios**:

1. **Given** a token signed with the active key at time T with maximum age A, **When** it is verified
   at any time from T to T + A inclusive, **Then** verification returns the signed facts unchanged.
2. **Given** the same token, **When** it is verified after T + A, **Then** the outcome is `expired`.
3. **Given** a token whose issue time is more than the allowed clock skew ahead of the verifier's
   clock, **When** it is verified, **Then** the outcome is `not-yet-valid`.
4. **Given** a token with any character of its payload or signature changed, **When** it is verified,
   **Then** the outcome is `bad-signature` or `malformed`, never success.
5. **Given** a token signed with a key ID the verifier does not hold, **When** it is verified,
   **Then** the outcome is `unknown-key`.
6. **Given** two keys held by the verifier (the active one and the previous one), **When** tokens
   signed by either are verified within their maximum age, **Then** both succeed; tokens are always
   signed with the active key.
7. **Given** the published test vectors, **When** an independent implementation signs and verifies
   them, **Then** it produces the same token strings and outcomes.

---

### User Story 2 - Every event has one shape, checked at both ends (Priority: P1)

A producer (R1.7 `tracker`, R4.4 `log-ingest`, R1.8 `stream-workers`) hands a typed event to a typed
topic and never chooses the key, the encoding or the framing itself; the key is taken from the event
(`event_id` for beacons), the event is validated, encoded as JSON and framed with its registered schema
ID. A consumer (R1.8 `stream-workers`) decodes each record into either a validated event or a typed
decode failure it can route to the dead-letter topic, which keeps the original bytes and key.

**Why this priority**: Constitution II requires beacon topics to be keyed by `event_id`, never by line
item; one schema at both ends is how counts stay comparable across `tracker`, `log-ingest`,
`stream-workers` and ClickHouse.

**Independent Test**: With no containers, encode valid and invalid events for each typed topic, decode
the bytes, and compare with the published valid and invalid examples; route a bad record to its
dead-letter form and check key, value and metadata.

**Acceptance Scenarios**:

1. **Given** a valid beacon event, **When** it is prepared for `beacons.raw`, **Then** the record's key
   is the event's `event_id`, and its value is the registry framing (format marker, schema ID) followed
   by the event as JSON.
2. **Given** an event that violates its schema (a float or negative price, an unknown beacon type, a
   missing `event_id`), **When** it is prepared for a topic, **Then** it is rejected as not retriable and
   nothing is sent; the failure names the offending fields but none of their values.
3. **Given** the bytes of a record written by any producer of the topic, **When** they are decoded,
   **Then** the result is the validated event and the schema ID it was framed with.
4. **Given** bytes without the framing marker, with invalid JSON, or with JSON that violates the schema,
   **When** they are decoded, **Then** the result is a decode failure with reason `framing`, `json` or
   `schema`, and no exception escapes.
5. **Given** a consumed record that failed, **When** its dead-letter record is built, **Then** it goes
   to that topic's declared dead-letter topic with the original key, the original value bytes, the
   original headers, and metadata headers naming the source topic, partition, offset, consumer, failure
   reason and time.
6. **Given** a record carrying fields that a newer schema version added, **When** an older consumer
   decodes it, **Then** it succeeds and ignores the unknown fields.

---

### User Story 3 - Topics and schemas exist before anything produces (Priority: P1)

A contributor runs the local stack (or CI starts it) and one idempotent provisioning step creates every
declared topic with its partitions, retention and cleanup policy, registers each typed topic's schema
in the schema registry with its compatibility rule, and confirms the broker no longer creates topics on
demand. Run again, it changes nothing. If the broker disagrees with a declaration it can't safely fix
(a partition count), it stops and says so.

**Why this priority**: With auto-creation on, a typo in a topic name silently creates a one-partition
topic and loses beacons for every consumer; without registered schemas, producers can't frame values.

**Independent Test**: Against the `core` profile, run provisioning twice and inspect the broker and the
registry; produce to an undeclared topic name and see it fail without creating the topic.

**Acceptance Scenarios**:

1. **Given** a fresh `core` stack, **When** provisioning runs, **Then** every declared topic exists with
   its declared partitions, retention and cleanup policy, and every typed topic's value schema is
   registered under its subject with its compatibility level.
2. **Given** provisioning has already run, **When** it runs again, **Then** it reports no changes and
   succeeds.
3. **Given** an existing topic with a different partition count than declared, **When** provisioning
   runs, **Then** it fails naming the topic and both counts, and changes nothing about that topic.
4. **Given** an existing topic whose retention or cleanup policy differs from the declaration, **When**
   provisioning runs, **Then** the topic is brought to the declared values and the change is reported.
5. **Given** the provisioned stack, **When** a client produces to a topic name that is not declared,
   **Then** the produce fails and no such topic appears on the broker.
6. **Given** a changed event schema that is not backward compatible with the registered version,
   **When** provisioning runs, **Then** it fails naming the subject, and the registered version is
   unchanged.
7. **Given** the CI integration job, **When** it starts the stack, **Then** provisioning has run before
   any integration test.

---

### User Story 4 - Beacon URLs are built and read by one rule (Priority: P2)

`ad-server` (R1.5) builds each tracking URL from the tracker's base URL, a beacon type (`b`) and the
token (`tk`); `tracker` (R1.7) reads a request's parameters with the same rule and learns either the
beacon type and token or that the request is malformed or names an unknown beacon type.

**Why this priority**: R1.7's 400 response ("malformed request or unknown `b`") and R1.5's VAST both
depend on it, but neither is built yet, so it is P2.

**Independent Test**: Build URLs for every beacon type and parse them back; parse the published
malformed examples.

**Acceptance Scenarios**:

1. **Given** a tracker base URL, a beacon type and a token, **When** the URL is built and its query is
   parsed, **Then** the same beacon type and token come back.
2. **Given** a query with `b` missing, empty, repeated or not a known beacon type, **When** it is
   parsed, **Then** the outcome distinguishes `unknown-beacon-type` (a present, single, non-empty `b`
   that is not a known type) from `malformed` (everything else).
3. **Given** a query with `tk` missing, empty, repeated, longer than the limit or containing characters
   outside the token alphabet, **When** it is parsed, **Then** the outcome is `malformed`.
4. **Given** a query with extra parameters, **When** it is parsed, **Then** they are ignored.

---

### User Story 5 - Control-plane inputs and the canonical model share the schemas (Priority: P3)

The control-plane request inputs in `packages/api` that describe a canonical entity (today: creating a
campaign) are derived from that entity's schema in `packages/schema`, so a field rule (an identifier's
format, an integer money amount, a time zone, a timestamp) is written once. The canonical model types
other packages already import keep their names and fields.

**Why this priority**: It removes duplication before R1.1 adds fields, but nothing breaks without it.

**Independent Test**: Run the existing `campaign-api` and `packages/api` tests unchanged; add cases for a
float money amount, an unknown time zone and a non-timestamp date, and see them rejected.

**Acceptance Scenarios**:

1. **Given** a valid campaign creation body as accepted today, **When** it is posted, **Then** it is
   still accepted, and the time zone still defaults to `UTC`.
2. **Given** a body with an unknown time zone or a start that is not a timestamp, **When** it is posted,
   **Then** it is rejected with 400.
3. **Given** the packages that import the canonical types today (`decisioning`, `testkit`, `openrtb`,
   `api`, `events`), **When** the repository is typechecked, **Then** it passes with no change to their
   imports.

---

### Edge Cases

- **Token at exactly its maximum age:** still valid; one millisecond later it is `expired`.
- **Verifier clock behind the issuer:** a token up to the allowed skew in the future is accepted; the
  billing grace period must cover maximum age plus that skew (recorded for R2.5).
- **Maximum age larger than the contract limit:** the issuer refuses to sign it; a verifier treats such
  a token as `malformed` even if its signature is valid.
- **Huge or hostile token:** anything longer than the limit is rejected before any decoding or
  signature work; decoding never throws.
- **Token signed with a retired key:** `unknown-key` once the verifier no longer holds that key ID.
- **Secret too short:** creating a signer or verifier with a secret below the minimum length fails at
  startup, never at request time.
- **Same token, many beacon types:** one token serves every tracking URL of one ad; `b` is not signed,
  so a client can send any beacon type for a real decision. Dedupe on `(event_id, beacon_type)` absorbs
  repeats (ADR 0006); fake quartiles cannot add spend, which comes from impressions only.
- **Replay of one beacon:** accepted until the token expires; dedupe removes the duplicates.
- **Money:** a price that is not a non-negative integer number of micros is rejected at signing, at
  verification and at encoding (ADR 0010).
- **Unknown fields in an event:** ignored on decode (forward compatibility); never present in what a
  producer encodes, because encoding validates first.
- **Schema registry down when a producer starts:** the typed producer is not ready and keeps retrying in
  the background; once it has its schema IDs, the registry is not needed again for the life of the
  process. Consumers never call the registry.
- **Schema not registered for the deployed code** (provisioning not run after a schema change): the
  typed producer never becomes ready and says which subject is missing.
- **Registry or broker down during provisioning:** provisioning fails within its time limit with a
  non-zero exit and a message naming the dependency; it is safe to rerun.
- **Partition count drift:** never changed automatically, because changing it moves keys between
  partitions and breaks per-partition dedupe for events in flight.
- **Compaction:** beacon topics must never be compacted: one `event_id` key carries several beacon
  types, and compaction would keep only the last.
- **Dead-letter of a dead-letter record:** not allowed; dead-letter topics have no dead-letter topic.
- **Record from a foreign producer with an empty key** (R0.2 surfaces it as `""`, and R0.2's producer
  refuses empty keys): decoding uses the value only; its dead-letter record gets the fixed key `-` and a
  metadata header saying the original key was empty.
- **`auctions` before R3.3:** the topic is declared and provisioned, but has no payload schema yet, so
  nothing can produce to it through a typed topic.

## Requirements *(mandatory)*

### Functional Requirements

**Event payloads and the canonical model (`packages/schema`)**

- **FR-001**: Every event payload, the canonical model types and the shared field rules (identifiers,
  event IDs, money in micros, timestamps, time zones, beacon types, beacon sources) MUST be defined
  once as runtime-validated schemas in `packages/schema`, with the static types inferred from them.
- **FR-002**: The canonical model types already exported (`Id`, `Micros`, `Advertiser`, `Campaign`,
  `FrequencyCap`, `LineItem`, `Creative`, `Deal`, `BeaconType`, `BeaconSource`, `BEACON_TYPES`,
  `isBeaconType`, `MICROS_PER_UNIT`) MUST keep their names and fields; only the beacon event changes
  shape (FR-003).
- **FR-003**: The beacon event (the value of `beacons.raw` and `beacons.clean`) MUST carry: event ID,
  beacon type, source, advertiser account, line item, creative, zone, listener ID, price in micros,
  token issue time, receive time, the client's IP address and user agent, and, optionally, the DSP
  billing notice URL.
- **FR-004**: Money fields MUST accept only non-negative safe integers (micros); timestamps in events
  MUST be integer milliseconds since the Unix epoch.
- **FR-005**: `packages/schema` MUST export a JSON Schema document for each event payload, generated
  from its runtime schema, and a committed copy of each document MUST be checked against the generated
  one by a unit test, so any change to an event shape is visible in review.
- **FR-006**: Every schema in `packages/schema` that is a contract MUST have published valid and invalid
  examples, checked by a contract test that producers and consumers both run.
- **FR-007**: `packages/schema` MUST stay pure (no I/O) and import no other workspace.

**Beacon URL parameters (`packages/schema`)**

- **FR-008**: `packages/schema` MUST define the beacon URL: the path, parameter `b` (one beacon type)
  and parameter `tk` (the token, at most the token length limit, in the token alphabet), with a builder
  and a parser.
- **FR-009**: The parser MUST return either the beacon type and token or an outcome of
  `unknown-beacon-type` or `malformed` as described in User Story 4, and MUST ignore other parameters.

**Control-plane inputs (`packages/api`)**

- **FR-010**: Request inputs in `packages/api` that describe a canonical entity MUST be derived from that
  entity's schema in `packages/schema`; inputs that are specific to one API stay in `packages/api` but
  use the shared field rules. Existing valid requests MUST stay valid.

**Signed tracking token (`packages/events`)**

- **FR-011**: The token MUST carry a format version, the signing key's ID, and signed claims: event ID,
  advertiser account, line item, creative, zone, listener ID, price in micros, issue time, maximum age,
  and, optionally, the DSP billing notice URL.
- **FR-012**: The token MUST be signed with a keyed hash over everything except the signature, and
  verification MUST compare signatures in constant time.
- **FR-013**: Verification MUST be pure apart from the injected clock and the keys passed in, and MUST
  return either the claims or exactly one of `malformed`, `unknown-key`, `bad-signature`, `expired`,
  `not-yet-valid`; it MUST NOT throw on any input.
- **FR-014**: A token MUST be rejected as `expired` when the verifier's clock is later than its issue
  time plus its maximum age, and as `not-yet-valid` when its issue time is more than the contract's
  clock skew ahead of the verifier's clock.
- **FR-015**: The maximum age MUST be a whole number of seconds between 1 and the contract's limit; the
  issuer's default and the limit are contract constants.
- **FR-016**: The verifier MUST accept several keys by key ID so keys can be rotated without rejecting
  tokens still in flight; the signer MUST sign with exactly one key. Secrets shorter than the minimum
  length MUST be refused when the signer or verifier is created.
- **FR-017**: A token MUST fit the beacon URL's `tk` limit; signing claims that would exceed it MUST
  fail at the issuer.
- **FR-018**: New event IDs MUST be generated by `packages/events` as time-ordered unique IDs.
- **FR-019**: The token format MUST be published with test vectors (key, claims, clock, expected token
  and outcomes) that a port in another language can check against.

**Topics, keys, encoding and dead-letter rules (`packages/events`)**

- **FR-020**: `packages/events` MUST declare every product topic: `beacons.raw`, `beacons.clean`,
  `auctions` and `dlq.beacons.raw`, each with its key field, partition count, retention, cleanup policy
  and (if it has one) its dead-letter topic. `TOPICS` MUST move here from `packages/schema` and be
  removed there.
- **FR-021**: Each typed topic MUST bind its value schema from `packages/schema` and derive the record
  key from the value (`event_id` for `beacons.*`); no caller passes a key for a typed topic.
- **FR-022**: Values MUST be encoded as UTF-8 JSON behind the schema registry's standard framing
  (format marker byte, then the 4-byte schema ID), and validated against their schema before encoding.
- **FR-023**: Decoding MUST return a validated value with its schema ID, or a decode failure with reason
  `framing`, `json` or `schema`, and MUST NOT need the registry.
- **FR-024**: A typed producer MUST resolve the schema ID of every topic it produces to at start-up, by
  looking up (never registering) its own schema in the registry, and MUST report not ready until it has
  them. Sends MUST reject a value that fails validation as `rejected` and not retriable, with field paths
  but no field values in the message.
- **FR-025**: Dead-letter records MUST keep the original key, value bytes and headers, add metadata
  headers (source topic, partition, offset, consumer, reason, failure time), and go only to the
  dead-letter topic declared for the source topic.
- **FR-026**: Every topic MUST use the delete cleanup policy; no topic is compacted.

**Provisioning and broker settings**

- **FR-027**: One provisioning command MUST, idempotently: confirm broker auto-creation of topics is
  off; create missing declared topics; bring retention and cleanup of existing declared topics to their
  declared values; fail without changing a topic whose partition count differs; register each typed
  topic's JSON Schema under its subject and set its compatibility level; and report what it changed.
- **FR-028**: Provisioning MUST take the replication factor from its caller (no default), so a
  production run can't silently create single-replica topics.
- **FR-029**: The local Compose broker MUST run with topic auto-creation off, and the CI integration job
  MUST run provisioning before the integration tests.
- **FR-030**: Provisioning MUST be the only writer of topic configuration and registry subjects; apps
  never create topics or register schemas.

**Scope guards and markers**

- **FR-031**: This entry MUST NOT change the R0.2 producer/consumer contract, wire any app to Kafka or to
  the token (R1.5, R1.7, R1.8), define the `auctions` payload (R3.3), decide podcast event IDs (R4.4),
  or route records to dead-letter topics (R1.8).
- **FR-032**: Every `MOCK(R0.6` marker MUST be removed, and no new mock behavior added to production
  code.
- **FR-033**: The agent notes and TSDoc headers of `packages/schema`, `packages/events` and
  `packages/api`, `.env.example`, docs/development.md and docs/testing.md MUST describe the result as it
  now exists.

### Key Entities

- **Beacon event**: one beacon of one ad decision, as written to `beacons.raw` and `beacons.clean`:
  event ID, beacon type, source, advertiser account, line item, creative, zone, listener, price (micros),
  issue time, receive time, IP, user agent, optional billing notice.
- **Tracking token**: version, key ID, signed claims (event ID, advertiser account, line item, creative,
  zone, listener, price, issue time, maximum age, optional billing notice), signature.
- **Verification outcome**: the claims, or one of `malformed`, `unknown-key`, `bad-signature`,
  `expired`, `not-yet-valid`.
- **Signing key**: key ID and secret; one active key for signing, a set for verifying.
- **Beacon URL**: tracker base URL, path, `b` (beacon type), `tk` (token).
- **Topic declaration**: name, key field, partition count, retention, cleanup policy, dead-letter
  topic, and (for typed topics) value schema and registry subject.
- **Framed value**: format marker, schema ID, JSON payload.
- **Decode outcome**: the value and its schema ID, or a decode failure with a reason.
- **Dead-letter record**: original key, value and headers plus failure metadata headers.
- **Registry subject**: subject name, JSON Schema document, compatibility level.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the published token test vectors produce the expected token string and outcome,
  and 100% of single-character mutations of a valid token are rejected.
- **SC-002**: Verifying a token, parsing a beacon URL's parameters and encoding a beacon event together
  take at most 0.25 ms at the 99th percentile on a developer machine, and signing one token at most
  0.1 ms, so they use under 1% of the beacon budget (30 ms) and the direct-sold budget (15 ms).
- **SC-003**: 100% of the published valid examples of each event payload encode, decode and come back
  equal; 100% of the invalid examples are rejected at encoding and at decoding.
- **SC-004**: Against a fresh `core` stack, provisioning creates every declared topic and subject on the
  first run and reports zero changes on the second.
- **SC-005**: After provisioning, a produce to an undeclared topic name fails and the broker's topic list
  is unchanged.
- **SC-006**: Every record built for a beacon topic is keyed by its event ID; no declared topic is keyed
  by line item, and none is compacted.
- **SC-007**: The repository typechecks and every existing unit test passes with no change to the
  imports of the packages that use the canonical types; searching for `MOCK(R0.6` finds nothing.
- **SC-008**: The unit tests need no containers; the provisioning and registry checks pass against the
  `core` Compose profile (constitution VII).

## Assumptions

- **Dependencies are in place.** R0.1 gives `bun run test:integration`, the `*.integration.test.ts`
  split, pinned Compose tags with a Redpanda healthcheck, `bun run infra:up --wait` and the CI
  `integration` job (specs/001-test-and-ci-harness). R0.2 gives `Producer`, `Consumer`,
  `ProduceRecord`, `ConsumedMessage`, `Headers`, `DeliveryError` and `partitionForKey` in
  `@open-sirius/events`, `createKafkaProducer`/`createKafkaConsumer` in `@open-sirius/events/kafka`, and
  `InMemoryBus` in `@open-sirius/events/testing` (specs/002-kafka-client-under-bun/contracts/events-bus.md).
  This entry uses them unchanged.
- **Encoding is JSON with the standard registry framing** (ARCHITECTURE.md
  [Data](../../ARCHITECTURE.md#data): "Zod … is the single source. JSON Schema is generated from it for
  the schema registry"). Protobuf for `beacons.*` stays a later option.
- **Subjects follow the topic-name rule** (`<topic>-value`); keys are plain UTF-8 strings with no schema.
- **Compatibility is backward-transitive** for every subject: a new schema must read every earlier
  version's data, so consumers are deployed before producers when a field is added. Additive optional
  fields are the only routine change.
- **The decoder does not consult the registry.** It checks the framing, then validates with the schema
  compiled into the code and ignores unknown fields, so consumers never depend on the registry at run
  time.
- **Producers look up, never register.** Registration is provisioning's job (FR-030), so a schema reaches
  the registry only through a reviewed change and a provisioning run.
- **Topic declarations:** `beacons.raw` and `beacons.clean` keyed by `event_id`, 12 partitions, 7 days'
  retention; `auctions` keyed by `request_id`, 6 partitions, 3 days; `dlq.beacons.raw` keyed by the
  original key, 3 partitions, 30 days; delete cleanup for all. Seven days covers a ClickHouse outage over
  a long weekend plus a billing rerun ("nothing is lost because Kafka retains the events", failure
  policy). `beacons.clean` has no dead-letter topic: its consumer is ClickHouse's Kafka engine, which
  can't write one. `dlq.beacons.raw` is written by `stream-workers` (R1.8).
- **Replication** comes from the environment (1 locally and in CI); the minimum in-sync replicas is 2
  when the replication factor is 3 or more, else 1.
- **Token encoding:** a versioned, URL-safe string of four dot-separated parts (version, key ID, base64url
  JSON claims, base64url HMAC-SHA256 over the first three parts). Full 256-bit tags; no encryption: the
  claims (including the listener ID) are visible to whoever holds the URL, as tracking URLs already are.
- **Maximum age:** issuer default 3,600 s (1 h); contract limit 21,600 s (6 h); allowed clock skew 30 s.
  This bounds the in-flight term of the overspend bound and sets the floor for R2.5's grace period
  (maximum age plus skew).
- **Key rotation:** keys come from one environment variable listing `keyId=secret` pairs, the first
  being the signer's active key; it replaces `EVENT_SIGNING_SECRET`. Secrets are at least 32 characters.
  How keys are distributed in production is Later.
- **Event IDs** are UUIDv7 (time-ordered, which suits the ClickHouse sort key); the event-ID rule accepts
  any 1–64 character identifier from a URL-safe alphabet, so R4.4 can define podcast IDs.
- **The beacon event gains `advertiserId` (the tenant in the ClickHouse sort key) and `issuedAt` (which
  sets the partition and billing day)**, and `receivedAt` becomes integer milliseconds; `ip` and
  `userAgent` become required (R1.7 puts them on every event; an absent user agent is the empty string).
  No code produces beacon events yet, so nothing breaks.
- **`b` is not signed.** One token serves all of an ad's tracking URLs (one signature per decision);
  beacon-type forgery is bounded by dedupe and by counting spend from impressions only.
- **`packages/api` scope:** `createCampaignInput` is derived from the campaign schema; the delivery
  query and onboarding inputs stay in `packages/api` (they are API-specific, home `packages/api` per
  constitution V) and use the shared field rules where one applies. `InMemoryCampaignStore` and its
  `MOCK(R1.1)` marker are untouched.
- **Latency is proved locally here.** SC-002 is a micro-benchmark on a developer machine; R1.5 and R1.7
  prove their end-to-end p99 with R0.7's histograms.
- **Who runs provisioning in production** is Later (deployment tooling); this entry covers local Compose
  and CI.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| Token maximum age: issuer default and contract limit | Default 1 h, limit 6 h, skew 30 s | A longer limit raises the overspend bound's in-flight term and R2.5's minimum grace period; a shorter one rejects quartiles of long-paused listens (as `expired`, 410) |
| Registry framing: standard prefix in the value, or schema ID in a header and plain JSON in the value | Standard prefix (format marker + 4-byte ID), which registry-aware tools and other-language clients read | With the prefix, R1.9's ClickHouse Kafka table reads the value as a raw string and strips the first 5 bytes before parsing JSON. A header-based ID lets ClickHouse read plain JSON directly, but is non-standard for other tools |
| Partition counts | 12 for `beacons.*`, 6 for `auctions`, 3 for `dlq.beacons.raw` | Partition counts can't be changed later without moving keys between partitions; more partitions allow more parallel consumers at some broker cost |
| Retention | 7 days for `beacons.*`, 3 days for `auctions`, 30 days for `dlq.beacons.raw` | Longer retention costs disk; shorter shortens how long a ClickHouse or `stream-workers` outage can last before events are lost |
| Compatibility level for registry subjects | Backward-transitive | Full-transitive would also let old consumers read new data by registry rule, but JSON Schema's rules make adding even an optional field hard under it |
