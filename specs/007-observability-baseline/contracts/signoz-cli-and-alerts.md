# Contract: SigNoz CLI, alert rule files and obs commands

- **Home:** `scripts/signoz.ts` (CLI; its header documents the commands), `infra/compose/signoz/alerts/`
  (rule files; listed in `infra/compose/signoz/README.md` as ours, not vendored), root `package.json`
  (`test:obs`, `bench:obs`). Not a Principle V service contract: it is the interface agents, the
  owner and later entries (R1.4, R1.5, R1.7, R2.4) use. Tasks put it in place; docs/observability.md
  links to it.
- **Choices:** [research.md R14–R15, R19](../research.md#r14-signoz-cli-additions-and-alert-rules).

## Commands

| Command | Needs | Does | Exit code |
|---|---|---|---|
| `bun run signoz services\|slow\|errors\|p99\|trace\|logs …` | `SIGNOZ_API_KEY` (viewer) | Unchanged commands (docs/observability.md) | 0; 1 on HTTP error; 2 on usage error |
| `bun run signoz budgets [service] [--since 30m]` | `SIGNOZ_API_KEY` (viewer) | For each `BUDGETS` entry: one line `<budget id>  <service>  p99=<ms> ms  threshold=<ms> ms  OK\|OVER\|n/a`, or `no data` | 0 (also when OVER: it reports, it does not gate); 1 on HTTP error |
| `bun run signoz apply-alerts [--dry-run]` | `SIGNOZ_EDITOR_API_KEY` (editor) | Validates every `infra/compose/signoz/alerts/*.json`, then creates or updates each rule by its name; `--dry-run` prints the plan | 0; 1 on HTTP error naming the file; 2 when only the viewer key is set (refuses before any call) |
| `bun run test:obs` | `obs` profile up, first admin signed up, `SIGNOZ_API_KEY`; `SIGNOZ_EDITOR_API_KEY` for the alert case | `OBS_INTEGRATION=1 bun test --path-ignore-patterns '**/node_modules/**' .obs.integration.test` | non-zero on any failure or when SigNoz or the key is missing (within 15 s) |
| `bun run bench:obs` | nothing | `bun apps/ad-server/bench/telemetry-overhead.ts` | non-zero when the p99 overhead exceeds 0.5 ms |

`budgets` imports `BUDGETS` from `@open-sirius/obs` (scripts may import packages), so metric names
and thresholds have one source. `budgets` with `threshold null` prints `n/a`.

Env: `SIGNOZ_URL` (default `http://localhost:3301`), `SIGNOZ_API_KEY`, `SIGNOZ_EDITOR_API_KEY`. Keys
come from the shell, never from a file in the repository; output never prints them.

## Alert rule files

- One file per rule: `infra/compose/signoz/alerts/<rule-name>.json`, in the JSON SigNoz's rules API
  accepts for the pinned version (v0.154.0), the same shape its UI exports, so it can be imported by
  hand too.
- Identity: the rule's `alert` (name) field equals the file name without `.json`. `apply-alerts`
  matches existing rules by that name.
- Checked by `infra/compose/signoz/alerts.test.ts` (unit): JSON parses; name matches file; exactly one
  metric referenced, and it is a `BUDGETS[*].metric`; when that budget has a threshold, the rule's
  threshold equals it (after unit conversion).

### The first rule: `ad-server-direct-sold-p99`

| Field | Value |
|---|---|
| Metric | `sirius.budget.direct_sold_decision.duration` |
| Filter | `service.name = 'ad-server'` |
| Aggregation | p99 over a 5 min window |
| Condition | above 15 ms (0.015 s), for the whole window |
| Evaluation | every 1 min |
| Severity | warning |
| Notification | none (open decision in spec.md) |

## Live-SigNoz suite files

- `scripts/signoz.obs.integration.test.ts`: the end-to-end suite (export a known trace, then every
  CLI command; alerts applied twice when the editor key is set).
- Every `*.obs.integration.test.ts` wraps its tests in `describe.skipIf(!process.env.OBS_INTEGRATION)`,
  so R0.1's `bun run test:integration` reports them as skipped.
