/**
 * Source connectors: one adapter per data source, mapping into the canonical model (anti-corruption layer).
 *
 * Pure: no (real connectors read files and HTTP APIs)
 * Contract home for: none
 * Roadmap: R5.1
 *
 * MOCK(R5.1): a naive in-memory CSV connector (no quoted fields) and a simple profiler. Real: a CSV and
 * one HTTP API connector with field profiling (ARCHITECTURE.md#5-data-onboarding-the-genai-part).
 */

export type Row = Record<string, string>;

export interface SourceSample {
  fields: string[];
  rows: Row[];
}

export interface Connector {
  readonly id: string;
  readonly kind: string;
  sample(limit: number): Promise<SourceSample>;
  read(): AsyncIterable<Row>;
}

export class CsvConnector implements Connector {
  readonly kind = "csv";
  private readonly fields: string[];
  private readonly rows: Row[];

  constructor(
    readonly id: string,
    text: string,
  ) {
    const [header = "", ...lines] = text.trim().split(/\r?\n/);
    this.fields = header.split(",").map((f) => f.trim());
    this.rows = lines.filter(Boolean).map((line) => {
      const cells = line.split(",");
      return Object.fromEntries(this.fields.map((f, i) => [f, (cells[i] ?? "").trim()]));
    });
  }

  async sample(limit: number): Promise<SourceSample> {
    return { fields: this.fields, rows: this.rows.slice(0, limit) };
  }

  async *read(): AsyncIterable<Row> {
    yield* this.rows;
  }
}

export type InferredType = "number" | "date" | "boolean" | "string" | "empty";

export interface FieldProfile {
  field: string;
  nullRate: number;
  distinct: number;
  inferredType: InferredType;
  examples: string[];
}

function inferType(values: string[]): InferredType {
  const present = values.filter((v) => v !== "");
  if (present.length === 0) return "empty";
  if (present.every((v) => v !== "" && !Number.isNaN(Number(v)))) return "number";
  if (present.every((v) => /^(true|false)$/i.test(v))) return "boolean";
  if (present.every((v) => !Number.isNaN(Date.parse(v)) && /\d{4}-\d{2}-\d{2}/.test(v))) return "date";
  return "string";
}

export function profile(sample: SourceSample): FieldProfile[] {
  return sample.fields.map((field) => {
    const values = sample.rows.map((r) => r[field] ?? "");
    return {
      field,
      nullRate: values.length ? values.filter((v) => v === "").length / values.length : 0,
      distinct: new Set(values).size,
      inferredType: inferType(values),
      examples: [...new Set(values.filter(Boolean))].slice(0, 3),
    };
  });
}
