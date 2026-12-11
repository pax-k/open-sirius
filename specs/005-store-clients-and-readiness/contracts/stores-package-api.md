# Contract: `@open-sirius/stores` API

- **Home:** `packages/stores` (new; constitution V "Anything else: the provider's package", named in
  [plan.md](../plan.md)). Tasks move this draft into `packages/stores/src/*.ts`; afterwards the code and
  its TSDoc header are authoritative and this file is history.
- **Consumers:** the ten apps in spec FR-010 (now); R1.3 (MinIO snapshots, Valkey pointer), R1.9 and
  R2.5 (ClickHouse reads), R2.2–R2.4 (Valkey counters and leases), R4.1 (creatives and renditions),
  R4.4 (CDN logs) later.
- **Choice and alternatives:** [research.md R1–R5 and D1](../research.md#d1-store-client-package-home-packagesstores).
- **Contract test:** `readinessCheckContract` (below), run against the four real checks in
  `packages/stores/src/checks.integration.test.ts` and against the fakes in
  `packages/stores/src/testing/fakes.test.ts`.
- **Pure:** no. Reads no environment except through `openStores(env, …)`'s argument. Opens no
  connection on import or construction.

## Main export `@open-sirius/stores`

```ts
import type { RedisClient, S3Client } from "bun";
import type { Database } from "@open-sirius/db";
import type { ReadinessCheck, ReadinessReason } from "@open-sirius/obs";

export type StoreName = "postgres" | "valkey" | "clickhouse" | "objects";
/** Reasons a store call fails; a subset of ReadinessReason. */
export type StoreFailureReason = Exclude<ReadinessReason, "pending">;

/** Never carries passwords, secret keys or tokens in message, address or cause chain text. */
export class StoreError extends Error {
  readonly name: "StoreError";
  readonly store: StoreName;
  readonly reason: StoreFailureReason;
  /** Redacted, e.g. redis://localhost:6379, http://sirius@localhost:8123/sirius, http://localhost:9000/sirius */
  readonly address: string;
  /** Store-specific code when the store reported one (ClickHouse exception code, S3 error code). */
  readonly code?: string;
  constructor(init: { store: StoreName; reason: StoreFailureReason; address: string; code?: string; message: string; cause?: unknown });
}
export function isStoreError(err: unknown): err is StoreError;

// --- Valkey (Bun.redis)
export interface ValkeyOptions {
  /** redis://[user:password@]host:port[/db] */
  url: string;
  connectTimeoutMs?: number; // default 2_000
}
export interface Valkey {
  /** Bun's client: autoReconnect on, offline queue OFF (commands fail at once while disconnected). */
  readonly client: RedisClient;
  readonly address: string;
  /** Reconnects if the client gave up, then PING → PONG. Rejects with StoreError. */
  readonly check: ReadinessCheck;
  close(): Promise<void>; // idempotent
}
export function createValkey(options: ValkeyOptions): Valkey;

// --- ClickHouse (HTTP interface)
export interface ClickHouseOptions {
  url: string;      // http://host:8123, no credentials in it (rejected if present)
  user: string;
  password: string; // sent as X-ClickHouse-Key, never in the URL
  database: string; // sent as the `database` URL parameter
  requestTimeoutMs?: number; // default 10_000
}
/** Values bound server-side: SQL uses {name:Type}, values go as param_name. */
export type ClickHouseParams = Readonly<Record<string, string | number | boolean | null>>;
export interface CallOptions {
  params?: ClickHouseParams;
  signal?: AbortSignal;
  timeoutMs?: number; // overrides requestTimeoutMs, must be > 0
}
export interface ClickHouse {
  readonly address: string;
  /** Appends FORMAT JSONEachRow; returns one object per row. 64-bit integers arrive as strings. */
  query<T extends Record<string, unknown>>(sql: string, options?: CallOptions): Promise<T[]>;
  /** DDL or DML without a result set. */
  command(sql: string, options?: CallOptions): Promise<void>;
  /** GET /ping is "Ok.", then SELECT 1 with credentials and database. */
  readonly check: ReadinessCheck;
}
export function createClickHouse(options: ClickHouseOptions): ClickHouse;

// --- Object store (Bun's S3 client, MinIO locally)
export interface ObjectStoreOptions {
  endpoint: string;        // http://localhost:9000
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  region?: string;         // default "us-east-1"
}
export interface ObjectStore {
  /** Bun's client, every option passed explicitly. */
  readonly client: S3Client;
  readonly bucket: string;
  readonly address: string; // endpoint/bucket
  /** LIST with maxKeys 1. NoSuchBucket → reason "missing". */
  readonly check: ReadinessCheck;
}
export function createObjectStore(options: ObjectStoreOptions): ObjectStore;

/** Top-level prefixes, one writer each (spec FR-019). */
export const OBJECT_PREFIXES: {
  readonly snapshots: "snapshots/";   // writer: snapshot-builder
  readonly creatives: "creatives/";   // writer: campaign-api
  readonly renditions: "renditions/"; // writer: media-worker
  readonly logs: "logs/";             // writer: CDN log delivery (apps/sim in tests); reader: log-ingest
};
export type ObjectPrefix = (typeof OBJECT_PREFIXES)[keyof typeof OBJECT_PREFIXES];
/** objectKey("snapshots/", "v12/index.bin") → "snapshots/v12/index.bin". Throws on "", leading "/", "..", "\\". */
export function objectKey(prefix: ObjectPrefix, path: string): string;

/** Creates the bucket if missing (HeadBucket, then CreateBucket, SigV4 via aws4fetch). Idempotent. */
export function ensureBucket(options: ObjectStoreOptions, signal?: AbortSignal): Promise<"created" | "exists">;

// --- Postgres adapter (handle from packages/db, R0.3)
/** database.ping(timeout from signal); DbUnavailableError → StoreError reason "unavailable" (or "timeout" on abort). */
export function postgresCheck(database: Database): ReadinessCheck;

// --- Composition from the environment
export type Env = Readonly<Record<string, string | undefined>>;
export class MissingSettingError extends Error {
  readonly name: "MissingSettingError";
  readonly setting: string; // e.g. "CLICKHOUSE_URL"
}
export interface OpenStores {
  readonly postgres?: Database;
  readonly valkey?: Valkey;
  readonly clickhouse?: ClickHouse;
  readonly objects?: ObjectStore;
  /** One check per opened store, keyed by StoreName. */
  readonly checks: Readonly<Partial<Record<StoreName, ReadinessCheck>>>;
  /** Closes every opened client. Idempotent. */
  close(): Promise<void>;
}
/**
 * Builds the named stores from `env` (no connection opened). Throws MissingSettingError for the first
 * required setting that is absent or empty. Settings in data-model.md "Store settings".
 */
export function openStores(env: Env, names: readonly StoreName[]): OpenStores;

// --- ClickHouse migrations
export interface ClickHouseMigrateResult { applied: number }
/** data-model.md "ClickHouse migration" and contracts/clickhouse-migrations.md. */
export function migrateClickHouse(ch: ClickHouse, options?: { folder?: string; signal?: AbortSignal }): Promise<ClickHouseMigrateResult>;
export const CLICKHOUSE_MIGRATIONS_FOLDER: string; // absolute path of infra/clickhouse/migrations
export class MigrationError extends Error {
  readonly name: "MigrationError";
  readonly file: string;
  readonly kind: "bad-name" | "checksum-mismatch" | "missing-file" | "failed";
}
```

Error mapping per store: [research.md R2–R4](../research.md#r2-valkey-through-bunredis). Postgres
through `postgresCheck` reports only `unavailable` or `timeout`, because R0.3's `DbUnavailableError`
does not separate authentication failures.

## Testing export `@open-sirius/stores/testing`

Never imported by production code (checked by a boundary test).

```ts
/** A check whose outcome a test controls: pass, fail with a reason, or hang until aborted. */
export interface FakeCheck {
  readonly check: ReadinessCheck;
  pass(): void;
  fail(reason: StoreFailureReason): void;
  hang(): void;
  readonly calls: number;
}
export function fakeCheck(initial?: "pass" | StoreFailureReason | "hang"): FakeCheck;
/** OpenStores with fake checks for `names` and no clients; close() records that it was called. */
export function fakeStores(names: readonly StoreName[]): OpenStores & { fakes: Record<StoreName, FakeCheck>; closed: boolean };

/** Contract every ReadinessCheck implementation passes. */
export function readinessCheckContract(name: string, make: () => Promise<{
  healthy: ReadinessCheck;    // against a reachable store
  unreachable: ReadinessCheck; // against a closed port
  close(): Promise<void>;
}>): void; // registers bun:test cases: healthy resolves < 1 s; unreachable rejects with StoreError
           // (reason unavailable or timeout) within 2.5 s; an aborted signal rejects with reason "timeout";
           // no configured secret appears in the error message or String(err)

/** Temporary resources for integration tests; each removes itself in close(). */
export function createTestClickHouse(env?: Env): Promise<{ ch: ClickHouse; database: string; close(): Promise<void> }>;
export function createTestBucket(env?: Env): Promise<{ objects: ObjectStore; close(): Promise<void> }>;
export function testKeyPrefix(): string; // "test:<epochMs>:<random>:" for Valkey keys
export const TEST_RESOURCE_PREFIX: "sirius_test_"; // ClickHouse databases; buckets use "sirius-test-"
```

## Commands (root `package.json`)

| Command | Runs | Reads | Exit |
|---|---|---|---|
| `bun run ch:migrate` | `packages/stores/src/cli/ch-migrate.ts` | `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_DATABASE` | 0 with `applied N migrations`; non-zero with the file name or the redacted address |
| `bun run s3:setup` | `packages/stores/src/cli/s3-setup.ts` | `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION` | 0 with `bucket <name> created` or `bucket <name> exists`; non-zero with the redacted address |

Both time out after 30 s overall and never print a secret.
