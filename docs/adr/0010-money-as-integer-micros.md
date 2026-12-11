# 0010. Money as integer micros, one currency per account

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Money appears in many places: line-item budgets and CPM prices in Postgres, deal floors in the snapshot, the price in every tracking token, `HINCRBY spend:{li}` in Valkey, budget leases, ClickHouse raw events, the ledger, and OpenRTB bids. No document fixed the unit:
- The ARCHITECTURE.md draft spoke of leases of "N dollars".
- OpenRTB prices are CPM decimals (`imp.bidfloor`, `bid.price`, the `${AUCTION_PRICE}` macro).
- `HINCRBY` and the Lua lease script need integers.
- The ledger is append-only, so a rounding error written there stays there.

Without one rule, R1.1, R2.2, R2.4, R2.5 and R3.2 would each pick their own unit.

## Decision

- **Every amount is an integer number of micros:** millionths of the account's currency unit (1 USD = 1,000,000 micros). The type is `Micros` in `packages/schema`. Floats never hold money inside open-sirius.
- **Prices are stored per thousand:** line items carry `cpmMicros`, floors are `floorCpmMicros`, budgets are `budgetMicros`.
- **Per-impression price:** `ad-server` computes it once per decision as `cpmMicros / 1000`, rounded to the nearest integer micro, and puts it in the tracking token as `priceMicros`. Spend counters, leases, raw events and the ledger only add these integers, so the daily close does no rounding.
- **OpenRTB boundary:** `rtb-gateway` converts at its edge and nowhere else. Outgoing floors are `floorCpmMicros / 1_000_000`; an incoming `bid.price` becomes `cpmMicros` with `Math.round(price × 1_000_000)`; macros such as `${AUCTION_PRICE}` are expanded from micros back to a decimal CPM.
- **One currency per account, no conversion.** Each advertiser account has one currency. Bids and amounts in any other currency are rejected, not converted.
- **Storage:** Postgres `bigint`, ClickHouse `Int64`, Valkey integers. In TypeScript, a plain `number` checked as an integer; values stay far below `Number.MAX_SAFE_INTEGER` (about 9 × 10^15 micros, or 9 billion units).

## Alternatives considered

| Option | Why not |
|---|---|
| Floating-point currency units | Rounding drift across billions of additions; `HINCRBY` needs integers |
| Integer cents | Too coarse: at a $2 CPM one impression is 0.2 cents |
| Decimal types (`numeric`, a decimal library) | No native support in Valkey or Lua; slower in JavaScript; not needed for sums of integers |
| `BigInt` everywhere | No JSON support, slower, and the safe-integer range is already large enough |
| Store per-impression prices instead of CPM | Every buyer and seller thinks in CPM; converting once per decision is simpler than converting every field |
| Multi-currency with conversion | Needs exchange-rate data, rate dates and rounding rules in the ledger; out of scope until an account needs it |

## Consequences

- **Easier:** spend, leases, the close and the ledger are exact integer sums; the overspend bound and budgets compare like with like.
- **Harder:** every display (console, reports, CSV export) converts micros to currency units, and every external format converts at its boundary.
- **Rounding:** converting a CPM to a per-impression price loses at most half a micro per impression (0.5 currency units per million impressions). A CPM that is a whole number of thousandths of a unit converts exactly.
- **Schemas:** R0.6 Zod schemas validate money fields as integers. R1.1 adds the account currency. R3.2 owns the OpenRTB conversion and its tests.
- **Revisit** if an account needs to buy or sell in more than one currency.
