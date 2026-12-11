# Quickstart: validate R0.1

Run everything from the repository root. Commands and checks: [contracts/test-commands-and-ci.md](contracts/test-commands-and-ci.md).

## 1. Toolchain

```bash
bun --version          # must equal the packageManager pin in package.json (bun upgrade if not)
bun install --frozen-lockfile
```

## 2. Unit gate without infrastructure (US1, SC-001)

```bash
docker compose -f infra/compose/docker-compose.yml --profile '*' down   # nothing running
bun test               # passes with no containers; includes golden, Compose and toolchain checks
                       # (no *.integration.test.ts is loaded: tasks T008 proves it with a temporary file)
```

## 3. Stack and seed test (US2, SC-002, SC-003)

```bash
cp .env.example .env   # if you have no .env yet
bun run infra:up       # returns once postgres, valkey, redpanda, clickhouse, minio are healthy
bun run test:integration   # seed test: one passing test per core service
docker compose -f infra/compose/docker-compose.yml stop clickhouse
bun run test:integration   # fails within 15 s, naming clickhouse and `bun run infra:up`
docker compose -f infra/compose/docker-compose.yml start clickhouse
```

## 4. Goldens (US3, SC-004)

```bash
bun test packages/testkit          # four VAST golden cases pass
# Change one character in packages/testkit/fixtures/vast/inline-full.xml:
bun test packages/testkit          # exactly that case fails, with line:column; revert the edit
```

## 5. Compose check (US2 scenario 5)

Temporarily change `redpanda`'s tag to `latest` in the Compose file: `bun test infra` fails naming
`redpanda`. Revert.

## 6. CI (US4, SC-005, SC-006)

Open a draft pull request. Expect five checks: `typecheck`, `unit`, `roadmap-graph`, `clean-install`,
`integration`, finishing within 15 minutes. To see each go red, push throwaway commits on the draft
branch (one at a time, reverted after): a type error; a failing `expect`; an edited ROADMAP.md status
without regenerating the graph; an import of a package the workspace does not declare; a `package.json`
change without `bun install`; a seed probe pointed at a wrong port. Close the draft afterwards.

## 7. Gates

```bash
bun run typecheck && bun test && bun run roadmap:graph --check && bun run test:integration
```
