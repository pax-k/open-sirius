# Contract: golden-fixture harness

- **Home:** `packages/testkit` (constitution V, "Anything else": the provider's package). A task in tasks.md moves
  this agreed version into `packages/testkit/src/golden.ts`, `src/goldens/vast.ts` and the TSDoc header
  of `src/index.ts`; code then imports it from `@open-sirius/testkit`.
- **Providers:** `packages/testkit`. **Consumers:** golden tests in `packages/testkit` (VAST now, OpenRTB
  from R3.1); any future port of `ad-server` (ADR 0001) that reuses the cases.
- **Stands in for:** players (VAST) and DSPs (OpenRTB), which are outside the repo (constitution V).
- Choice and alternatives: [research.md R8](../research.md#r8-golden-harness-design-it-twice).

## Types and functions

```ts
/** One golden case: a builder input; its expected bytes are in fixtures/<kind>/<name>.<ext>. */
export interface GoldenCase<I> {
  /** File-name safe: /^[a-z0-9]+(-[a-z0-9]+)*$/. Unique within its kind. */
  readonly name: string;
  readonly input: I;
}

export type GoldenKind = "vast" | "openrtb";          // "openrtb" used from R3.1
export const GOLDEN_EXTENSION: Record<GoldenKind, string> = { vast: ".xml", openrtb: ".json" };

export type GoldenResult =
  | { ok: true }
  | {
      ok: false;
      /** 0-based offset of the first differing UTF-16 code unit (or the shorter length). */
      offset: number;
      /** 1-based line and column of `offset` in the expected text. */
      line: number;
      column: number;
      /** Up to 40 chars around `offset` in each text, with "\n" shown as "⏎". */
      expected: string;
      actual: string;
    };

/** Pure. Byte-for-byte (code-unit) comparison; no trimming or newline normalization. */
export function compareGolden(actual: string, expected: string): GoldenResult;

/** Pure. One message: case name, kind, line:column, both snippets, and the reminder
 *  "edit the fixture in the same change and say why (docs/testing.md#golden-fixtures)". */
export function formatGoldenMismatch(kind: GoldenKind, caseName: string, result: Extract<GoldenResult, { ok: false }>): string;

/** VAST cases, captured from packages/vast as of R0.1. */
export const vastGoldenCases: readonly GoldenCase<VastAd | undefined>[];
```

## Files

- `packages/testkit/fixtures/<kind>/<name><ext>`: the exact expected bytes. No trailing newline unless
  the builder emits one. Protected by `.gitattributes`: `packages/testkit/fixtures/** -text`.
- Every case has exactly one file and every file has exactly one case (checked by a test).

## Rules

- The harness never writes fixtures. Changing one is a hand edit in the same change as the output
  change, explained in review.
- Golden tests are `*.test.ts` (not integration tests), so they run in `bun test` with no infrastructure.
- `src` modules of testkit stay pure; reading fixture files happens only in `*.golden.test.ts` files.

## Examples

- Valid: `compareGolden("<a/>", "<a/>")` → `{ ok: true }`.
- Mismatch: `compareGolden("<a/>\n", "<a/>")` → `{ ok: false, offset: 4, line: 1, column: 5, … }`.
- Mismatch on line 2: `compareGolden("x\ny", "x\nz")` → `line: 2, column: 1`.
- Invalid case name `"Inline Full"` → the orphan/name test fails naming it.
