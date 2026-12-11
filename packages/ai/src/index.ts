/**
 * LLM client, mapping proposals, deterministic validators and evals for the control plane only.
 *
 * Pure: no (the real client calls an LLM)
 * Contract home for: none
 * Roadmap: R5.2, R5.3
 *
 * Propose, then verify (docs/adr/0005-genai-in-control-plane-only.md).
 * MOCK(R5.2, R5.3): `proposeMapping` matches field names heuristically. Real: R5.2 sends a profiled
 * sample through LiteLLM or Ollama with a versioned prompt; R5.3 turns the result into reviewed
 * proposals (ARCHITECTURE.md#5-data-onboarding-the-genai-part).
 */

export interface FieldMapping {
  sourceField: string;
  targetField?: string;
  /** 0–1. */
  confidence: number;
  reason: string;
}

export interface MappingProposal {
  sourceId: string;
  model: string;
  promptVersion: string;
  mappings: FieldMapping[];
}

export interface LlmClient {
  complete(prompt: string, options?: { model?: string; maxTokens?: number }): Promise<string>;
}

/** MOCK(R5.2): stands in for the LLM client. Real: a LiteLLM / Ollama client with cost tracking. */
export class MockLlm implements LlmClient {
  async complete(): Promise<string> {
    return "{}";
  }
}

const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

export function proposeMapping(sourceId: string, sourceFields: string[], targetFields: string[]): MappingProposal {
  const targets = targetFields.map((t) => ({ t, n: normalize(t) }));
  const mappings = sourceFields.map((sourceField): FieldMapping => {
    const n = normalize(sourceField);
    const exact = targets.find((t) => t.n === n);
    if (exact) return { sourceField, targetField: exact.t, confidence: 0.95, reason: "same name after normalization" };
    const partial = targets.find((t) => n.includes(t.n) || t.n.includes(n));
    if (partial) return { sourceField, targetField: partial.t, confidence: 0.6, reason: "names overlap" };
    return { sourceField, confidence: 0, reason: "no match" };
  });
  return { sourceId, model: "mock-heuristic", promptVersion: "v0", mappings };
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/** Deterministic checks a proposal must pass before a person reviews it. */
export function validateMapping(proposal: MappingProposal, requiredTargets: string[]): ValidationResult {
  const errors: string[] = [];
  const mapped = proposal.mappings.filter((m) => m.targetField);
  for (const required of requiredTargets) {
    if (!mapped.some((m) => m.targetField === required)) errors.push(`required field "${required}" is not mapped`);
  }
  const seen = new Map<string, string>();
  for (const m of mapped) {
    const other = seen.get(m.targetField!);
    if (other) errors.push(`"${m.sourceField}" and "${other}" both map to "${m.targetField}"`);
    seen.set(m.targetField!, m.sourceField);
  }
  return { ok: errors.length === 0, errors };
}

/** Eval: share of source fields mapped as in a known-good mapping. */
export function scoreAgainst(proposal: MappingProposal, golden: Record<string, string>): number {
  const fields = Object.keys(golden);
  if (fields.length === 0) return 1;
  const correct = fields.filter((f) => proposal.mappings.find((m) => m.sourceField === f)?.targetField === golden[f]);
  return correct.length / fields.length;
}
