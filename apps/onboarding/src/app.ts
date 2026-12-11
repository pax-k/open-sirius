import { onboardingRoutes, type ProposalResult, type ProposeInput } from "@open-sirius/api";
import { createService } from "@open-sirius/obs";

// MOCK(R0.5): /readyz always reports ready. Real: readiness checks the stores this app reads and writes (ARCHITECTURE.md#apps).
const { app, log } = createService("onboarding");

// MOCK(R5.1, R5.2, R5.3): returns a fixed proposal for any input; the CSV is not read. Real: profiles the
// sample through a connector (R5.1), has a model propose a mapping with evals (R5.2), then runs
// deterministic validators and queues it for review (R5.3); backfill is R5.4
// (ARCHITECTURE.md#5-data-onboarding-the-genai-part).
async function proposeMock(input: ProposeInput): Promise<ProposalResult> {
  return {
    sourceId: input.sourceId,
    model: "mock",
    mappings: [
      { sourceField: "show_name", targetField: "zone.name", confidence: 0.95, reason: "MOCK: fixed mapping" },
      { sourceField: "downloads", targetField: "delivery.impressions", confidence: 0.9, reason: "MOCK: fixed mapping" },
      { sourceField: "episode_date", targetField: "delivery.date", confidence: 0.85, reason: "MOCK: fixed mapping" },
    ],
    valid: true,
    errors: [],
  };
}

app.route("/", onboardingRoutes(proposeMock));

export { app, log };
