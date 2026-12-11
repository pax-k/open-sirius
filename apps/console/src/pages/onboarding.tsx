import type { ProposedField } from "@open-sirius/api";
import { DataTable, MockNotice, PageHeader } from "@open-sirius/ui";

// MOCK(R5.3): hard-coded sample proposal. Real: proposals from onboarding, which an operator approves or
// edits here (ARCHITECTURE.md#5-data-onboarding-the-genai-part), through the typed Hono RPC client and
// TanStack Query. The `/api/onboarding` proxy below is an assumption (open decision, R1.2's plan):
//
//   import { onboardingClient } from "@open-sirius/api";
//   const api = onboardingClient("/api/onboarding"); // assumes a console proxy (open, R1.2)
//   const propose = useMutation({
//     mutationFn: async (input: { sourceId: string; csv: string }) =>
//       (await api.sources.propose.$post({ json: input })).json(),
//   });
//
const SAMPLE_PROPOSAL: ProposedField[] = [
  { sourceField: "station_call_sign", targetField: "stationId", confidence: 0.94, reason: "sample: call signs identify stations" },
  { sourceField: "air_date", targetField: "date", confidence: 0.88, reason: "sample: ISO dates" },
  { sourceField: "promo_code", targetField: null, confidence: 0.31, reason: "sample: no matching canonical field" },
];

export function OnboardingPage() {
  return (
    <>
      <PageHeader title="Onboarding" />
      <MockNotice>sample mapping proposal. Proposals will come from the onboarding service.</MockNotice>
      <DataTable rows={SAMPLE_PROPOSAL} />
    </>
  );
}
