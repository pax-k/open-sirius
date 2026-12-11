# Research: Test and CI harness (R0.1)

Each decision: what was chosen, why, and what else was considered. Facts checked on this machine
(Bun 1.4.1) are marked **verified**; facts to confirm during implementation are marked **verify**.

## R1. Excluding integration tests from `bun test`

- **Decision:** root `bunfig.toml` with `[test] pathIgnorePatterns = ["**/*.integration.test.ts"]`.
  `test:integration` is `bun test --path-ignore-patterns '**/node_modules/**' .integration.test`.
- **Why:** **verified** in a scratch project: `**/*.integration.test.ts` excludes the files at any
  depth (`*.integration.test.ts` without `**/` does not match nested files). A command-line
  `--path-ignore-patterns` replaces the bunfig value entirely (Bun docs, test/configuration), so the
  integration script re-enables those files, and the positional filter `.integration.test` selects
  only them. With no matching files `bun test` exits 1 with "filters did not match any test files",
  which satisfies FR-002 ("fails when none are found").
- **Alternatives:** a separate `tests/integration/` root (`[test] root`), rejected because
  docs/testing.md and the constitution put integration tests next to the code by file name; an env
  flag that makes integration tests `test.skip` themselves, rejected because skipped tests still load
  their imports and a forgotten flag passes silently.

## R2. Isolated linker pinned explicitly

- **Decision:** `[install] linker = "isolated"` in the same root `bunfig.toml`.
- **Why:** `bun.lock` has `configVersion: 1`, under which Bun defaults workspaces to isolated today, but
  the default is a Bun policy that can change. The capabilities.md risk row names the hoisted fallback
  as a bunfig switch, so the explicit setting is the place the owner would flip.
- **Alternative:** rely on the default; rejected (implicit policy).

## R3. Clean-install check

- **Decision:** a CI job on a fresh runner with no `node_modules` cache that runs
  `bun install --frozen-lockfile`, then `bun run typecheck` and `bun test`. Under the isolated linker an
  undeclared import fails to resolve in `tsc` (module resolution is per workspace `node_modules`) and at
  test runtime. The other jobs also install with `--frozen-lockfile`.
- **Why:** this is exactly what the capabilities.md risk row asks ("check that `bun install`, `bun test`
  and `tsc` resolve workspace packages and the catalog in a clean install and in CI").
  `--frozen-lockfile` fails when `package.json` and `bun.lock` disagree (Bun docs, pm/cli/install).
- **Alternatives:** a static import scanner comparing imports to each `package.json`, rejected as
  speculative for now (the linker plus `tsc` already enforce it; revisit if `tsc` misses a case such as
  type-only imports); a local "nuke node_modules" script, rejected because it is destructive and CI
  already gives a clean machine.
- **Caching:** none in v1 (no `node_modules` cache, no Bun store cache). The install is small; a store
  cache keyed by `bun.lock` can be added later without changing the check.

## R4. One Bun version

- **Decision:** `"packageManager": "bun@1.4.5"` in the root `package.json`. CI uses
  `oven-sh/setup-bun` with `bun-version-file: package.json`. A unit test
  `scripts/toolchain.test.ts` reads the field and fails when `Bun.version` differs, saying which version
  to install.
- **Why:** the root CLAUDE.md makes `package.json` the home of dependency versions. setup-bun lists
  `package.json` among supported version files (**verified** from its README; **verify** it reads
  `packageManager` and not only `engines`; if not, the workflow reads the field with one `bun -e` step
  and passes `bun-version`). 1.4.5 is the latest stable and matches the `bun-types` 1.4.5 already in
  the lockfile.
- **Alternatives:** a `.bun-version` file (a second home for a version); `engines.bun` (Bun does not
  enforce it for the root).

## R5. Compose pins and healthchecks

- **Decision:** every image tag in every profile names at least `major.minor` (or a vendor dated
  release tag such as MinIO's `RELEASE.<date>`). Healthchecks, each with interval, timeout, retries
  and start period:
  - `redpanda`: `rpk cluster health --exit-when-healthy` (or `curl -f localhost:9644/v1/status/ready`).
  - `clickhouse`: `clickhouse-client --query "SELECT 1"` (or `wget --spider -q localhost:8123/ping`).
  - `minio`: `mc ready local` (the `minio/minio` image ships `mc`; recent images have no `curl`).
  - `redpanda-console`: `depends_on: { redpanda: { condition: service_healthy } }`, no healthcheck.
  **Verify** each command exists in the pinned image by running the healthcheck during
  implementation.
- **Which versions:** the implementer picks the newest stable tag of each image at implementation
  time, pulls it, and runs `bun run infra:up` plus the seed test. `valkey/valkey:8` and
  `pgvector/pgvector:pg17` move to a minor-pinned tag of the same major (`8.x`, `0.8.x-pg17`).
  `obs` tags are already pinned and stay.
- **MinIO:** upstream stopped publishing community images in late 2025 (**verify** the last published
  `RELEASE.*` tag on Docker Hub). Pin that tag; a replacement is an owner decision with an ADR
  (spec.md, Open decisions).
- **Enforcement:** `infra/compose/compose.test.ts` (unit, no infrastructure) parses the Compose file with
  `Bun.YAML.parse` (**verified** available in Bun 1.4.1) and checks FR-005, FR-006/FR-007 and FR-008.
- **Alternatives:** digest pins (`image@sha256:`), rejected for readability now (spec Assumptions);
  "wait-for-it" scripts instead of healthchecks, rejected because `docker compose up --wait` already
  waits on healthchecks.

## R6. Seed integration test

- **Decision:** `infra/compose/core-probes.ts` exports `coreProbes`, a table keyed by Compose service
  name, each entry with the env variables it reads and a `probe(env, signal)` function using only Bun
  built-ins: `Bun.sql` (`select 1`), `Bun.redis` (`PING`), `Bun.connect` (Kafka TCP), `fetch` (schema
  registry `/subjects`, Pandaproxy `/topics`, Redpanda Console `/`, ClickHouse `/ping` and an
  authenticated `SELECT 1`, MinIO `/minio/health/live`). `infra/compose/core-services.integration.test.ts`
  runs one test per entry with a 3 s probe limit (below `bun test`'s 5 s default). The unit test in R5
  checks that `Object.keys(coreProbes)` equals the set of `core` services.
- **Why here:** locality with the Compose file it checks; it is not an app or package, so it imports no
  workspace and needs no `package.json`. `infra/**/*.ts` is added to the root `tsconfig.json` `include`
  so typecheck covers it. The probe table is a separate module so the unit check can import it without
  loading the integration test file (importing a test file registers its tests).
- **Alternatives:** in `packages/testkit` (its notes forbid Compose services); in `scripts/` (repo
  tooling, not tests of infrastructure); one probe per *port* rather than per *service* (no clean way to
  check coverage against the Compose file).
- **Env:** variable names from `.env.example`, plus a new `REDPANDA_CONSOLE_URL=http://localhost:8080`.
  CI copies `.env.example` to `.env`; Bun loads it.

## R7. CI layout (GitHub Actions)

- **Decision:** one workflow `.github/workflows/ci.yml`, triggers `pull_request` and `push` to `main`,
  `permissions: contents: read`, `concurrency` group per ref with `cancel-in-progress: true`, runner
  `ubuntu-24.04`, actions pinned to full commit SHAs with a version comment (`actions/checkout` v4/v5,
  `oven-sh/setup-bun` v2; **verify** SHAs). Five jobs, each `timeout-minutes` set:
  | Job id (check name) | Steps after checkout, setup-bun, `bun install --frozen-lockfile` | Timeout |
  |---|---|---|
  | `typecheck` | `bun run typecheck` | 10 |
  | `unit` | `bun test` | 10 |
  | `roadmap-graph` | `bun run roadmap:graph --check` | 5 |
  | `clean-install` | (install is the check) then `bun run typecheck` and `bun test` with no caches | 10 |
  | `integration` | `cp .env.example .env`; `docker compose -f infra/compose/docker-compose.yml --profile core up -d --wait --wait-timeout 180`; `bun run test:integration`; on failure `docker compose … logs --no-color`; always `docker compose … --profile '*' down -v` | 15 |
- **Why separate jobs:** FR-021 asks for one named check per gate, which is also what branch protection
  marks as required. `clean-install` overlaps `typecheck` and `unit` today because those also install
  fresh; it stays separate so that adding a cache to the fast jobs later cannot remove the clean-install
  guarantee.
- **Alternatives:** one job with steps (one check name, first failure hides the rest); a reusable
  composite action for setup (shallow today: three lines; revisit if steps grow).

## R8. Golden harness: Design It Twice

The harness API in `packages/testkit` is a new public surface (Principle V row "Anything else": the
provider's package, here `packages/testkit`). Requirement: compare a builder's output byte-for-byte with
a checked-in file, report the first difference, catch orphans, work for `vast` now and `openrtb` from
R3.1, no infrastructure, no automatic rewrite, no dependency cycles between workspaces.

### Design A: fixtures only, tests in the producer package

`packages/vast/src/golden.test.ts` imports fixture text from `@open-sirius/testkit` (exports
`./fixtures/*`) and calls `expect(actual).toBe(fixture)`.
- Surface: a file export pattern only. Hidden behavior: none.
- Dependencies: `vast` → `testkit` (dev). For R3.1, `openrtb` → `testkit` while `testkit` → `openrtb`
  already exists: a **workspace cycle**.
- Errors: `toBe` diff of two long strings, no line/column. Orphans: not detected.
- Verdict: loses on the cycle and on FR-014/FR-015.

### Design B: an assertion helper that does file I/O

`expectGolden(kind, name, actual)` exported from `testkit`, reading `fixtures/<kind>/<name>` with
`Bun.file`, optionally writing it under `GOLDEN_UPDATE=1`.
- Surface: one function. Hidden: path layout, read, diff, update.
- Dependencies: callable from any package, but the same cycle as A for `openrtb` if called from there.
- Errors: good message. Testability: needs the filesystem to test itself.
- Verdict: puts I/O in testkit `src` (its notes say "no I/O"), and the write mode conflicts with "never
  update a fixture just to make a test pass" (FR-017).

### Design C (chosen): case tables in testkit, pure comparison, golden tests in testkit

- `packages/testkit/src/golden.ts`: `compareGolden(actual: string, expected: string): GoldenResult`,
  pure, returning `{ ok: true }` or `{ ok: false, line, column, offset, expected, actual }` (snippets
  around the first difference, with `\n` made visible) and `formatGoldenMismatch(caseName, result)`.
- `packages/testkit/src/goldens/vast.ts`: `vastGoldenCases: readonly GoldenCase<VastAd | undefined>[]`
  where `GoldenCase<I> = { name: string; input: I }`; the fixture file is `fixtures/vast/<name>.xml`.
- `packages/testkit/src/vast.golden.test.ts`: for each case, builds with `buildVast(input)`, reads the
  fixture bytes with `Bun.file` (I/O in a test file, not in `src` modules), and fails with
  `formatGoldenMismatch`. A second test lists `fixtures/vast/*.xml` with `Bun.Glob` and checks the set
  of names equals the set of cases (FR-015).
- Surface: `compareGolden`, `formatGoldenMismatch`, `GoldenCase`, `vastGoldenCases`. Hidden: diff
  location and message format.
- Dependencies: `testkit` → `vast` (new dependency), `testkit` → `openrtb` (exists). Neither producer
  depends on testkit, so there is no cycle; R3.1 adds `goldens/openrtb.ts`, `openrtb.golden.test.ts` and
  `fixtures/openrtb/*.json` with no interface change (FR-018).
- Errors: line and column of the first difference (FR-014). Testability: `compareGolden` is pure and
  unit-tested without files.
- Trade-off: `bun test packages/vast` alone does not run the goldens; `bun test` (the gate) does, and the
  `packages/vast` notes are updated to say "goldens: `bun test packages/testkit`". The case inputs are
  exported, so a future port of `ad-server` (ADR 0001) can reuse them.

**Recommendation: C.** A loses on the cycle and on diagnostics; B loses on I/O in `src` and on the
write mode. The deletion test holds for C: without `compareGolden`, each golden test would re-implement
first-difference reporting.

### Fixture details

- Byte-for-byte: no trimming, no newline normalization. Today's `buildVast` output has no trailing
  newline, so fixture files have none either (the mismatch message makes an extra final newline obvious).
- `.gitattributes`: `packages/testkit/fixtures/** -text` so Git never converts line endings (FR-016).
- Cases (FR-013): `no-fill`, `inline-full` (two impressions, all five tracking events, error URL; the
  sample creative `cr-northwind-30`), `inline-escaping` (title and ad id with `& < > "`, a media URL
  containing `]]>`), `inline-minimal` (one impression, empty tracking, no error URL).
- Fixtures are captured once from today's builder by the implementer (a one-off `bun -e` printing
  `buildVast(case.input)`), then reviewed by reading them, not regenerated by the harness.

## R9. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow or down | Behavior |
|---|---|---|
| GitHub Actions | Outage or queueing | No CI result; nothing merges through required checks; gates still run locally |
| Container registries (Docker Hub, ghcr.io) | Pull fails or rate-limited | `integration` fails at `up`; recovery is a re-run; no fallback tag |
| A `core` service in CI | Never healthy | `up --wait` fails after 180 s, logs printed, `down -v` runs |
| A `core` service locally | Not started or stopped | Its seed probe fails after 3 s, naming the service and `bun run infra:up` |
| npm registry during install | Down | Install fails; the job is re-run |

None of these is per-request: no app's runtime behavior changes, so no ARCHITECTURE.md failure-policy
row is added.

## R10. Spans and latency

Not applicable: R0.1 is before R0.7 and adds no per-request code.
