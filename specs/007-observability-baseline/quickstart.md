# Quickstart: validating R0.7

Run from the repository root after implementation. Each step names the story and success criteria it
proves. Commands and file names: [contracts/signoz-cli-and-alerts.md](contracts/signoz-cli-and-alerts.md);
names and settings: [contracts/telemetry-conventions.md](contracts/telemetry-conventions.md).

## Prerequisites

- R0.1 done (`bunfig.toml`, `bun run test:integration`, pinned Bun).
- Docker with about 4 GB for the `obs` profile.
- For steps 4–7: SigNoz set up once (docs/observability.md "First run only"), and in your shell a
  `signoz-viewer` key as `SIGNOZ_API_KEY`; for step 7 also a `signoz-editor` key as
  `SIGNOZ_EDITOR_API_KEY`.

## 1. Gates without infrastructure (US1, US2, US4; SC-002, SC-005, SC-006, SC-007, SC-009)

```bash
bun install --frozen-lockfile
bun run typecheck
bun test
```

Expected: all pass with no container running. The `packages/obs` tests cover the budget catalog
against ARCHITECTURE.md, span naming, exception-once, sampling (including the 100,000-trace ratio
check and untrusted `traceparent`), redaction of planted values, the carrier round trip, the
collector-down warning limit, and OTLP export to a loopback receiver.

## 2. Overhead benchmark (US1; SC-003)

```bash
bun run bench:obs
```

Expected: p50 and p99 for "off" and "on"; the p99 difference is at most 0.5 ms and the command exits 0.

## 3. Default integration run stays `core`-only (US3 scenario 5)

```bash
bun run infra:up
bun run test:integration
```

Expected: passes; the `*.obs.integration.test.ts` suites are reported as skipped.

## 4. Live SigNoz end to end (US3; SC-001, SC-008, SC-010)

```bash
bun run infra:obs
bun run test:obs
```

Expected: passes. Then stop the profile's ingester (`docker compose -f infra/compose/docker-compose.yml
stop signoz-ingester`) or unset the key and run `bun run test:obs` again: it fails within 15 s with the
setup hint. Restart the ingester afterwards.

## 5. An agent's loop by hand (US3; SC-001)

```bash
bun run dev:loop     # in one terminal
TID=$(openssl rand -hex 16); SID=$(openssl rand -hex 8)
curl -s -H "traceparent: 00-$TID-$SID-01" 'http://localhost:4000/vast?zone=zone-1' >/dev/null
sleep 5; bun run signoz trace $TID
```

Expected: a tree with `ad-server  GET /vast`. Repeat 10 times; each trace appears within 30 s.

## 6. Budgets after a burst (US1 scenario 6)

```bash
bun -e 'for (let i = 0; i < 2000; i++) await fetch("http://localhost:4000/vast?zone=zone-1"); for (let i = 0; i < 2000; i++) await fetch("http://localhost:4002/t?b=impression&tk=x")'
sleep 30; bun run signoz budgets --since 5m
```

Expected: `direct_sold_decision  ad-server  p99=… ms  threshold=15 ms  OK` and
`beacon  tracker  p99=… ms  threshold=30 ms  OK`; the other four rows print `no data`.

## 7. Alert pattern (US5)

```bash
bun run signoz apply-alerts --dry-run
bun run signoz apply-alerts && bun run signoz apply-alerts
SIGNOZ_EDITOR_API_KEY= bun run signoz apply-alerts; echo "exit $?"
```

Expected: the dry run lists `ad-server-direct-sold-p99`; after two applies the SigNoz Alerts page
shows it once; without the editor key the command exits 2 before calling SigNoz.

## 8. Collector down (US4 scenario 4; SC-004)

With `dev:loop` running, stop `signoz-ingester` for 5 minutes while the step 6 burst loops. Expected:
every request answers as before; each app logs at most 6 `telemetry export failed` warnings per
signal; after restarting the ingester new traces appear again.

## 9. Housekeeping

```bash
grep -rnE "MOCK\([^)]*R0\.7[,)]" apps packages scripts infra docs   # expected: no output
bun run roadmap:graph --check
```
