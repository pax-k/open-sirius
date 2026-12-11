import type { DeliveryRow } from "@open-sirius/api";
import { DataTable, MockNotice, PageHeader } from "@open-sirius/ui";

// MOCK(R1.9): hard-coded sample rows. Real: delivery rows from reporting-api through the typed Hono RPC
// client and TanStack Query (ARCHITECTURE.md#apps). The `/api/reporting` proxy below is an assumption;
// how the console reaches services is an open decision for R1.2's plan:
//
//   import { reportingClient } from "@open-sirius/api";
//   const api = reportingClient("/api/reporting"); // assumes a console proxy (open, R1.2)
//   const { data } = useQuery({
//     queryKey: ["delivery", from, to],
//     queryFn: async () => (await (await api.reports.delivery.$get({ query: { from, to } })).json()).rows,
//   });
//
const SAMPLE_DELIVERY: DeliveryRow[] = [
  { date: "2027-01-01", lineItemId: "li-morning-show", impressions: 12840, completes: 11902, spendMicros: 96_300_000 },
  { date: "2027-01-02", lineItemId: "li-morning-show", impressions: 13115, completes: 12210, spendMicros: 98_362_500 },
  { date: "2027-01-02", lineItemId: "li-podcast-mid", impressions: 4210, completes: 3998, spendMicros: 52_625_000 },
];

export function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" />
      <MockNotice>sample rows. Delivery reports will come from reporting-api (ClickHouse).</MockNotice>
      <DataTable rows={SAMPLE_DELIVERY} />
    </>
  );
}
