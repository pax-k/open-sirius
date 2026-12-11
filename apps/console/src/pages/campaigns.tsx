import { DataTable, MockNotice, PageHeader } from "@open-sirius/ui";

type CampaignRow = {
  id: string;
  advertiserId: string;
  name: string;
  timezone: string;
  startsAt: string;
  endsAt: string;
};

// MOCK(R1.2): hard-coded sample rows. Real: campaigns from campaign-api through the typed Hono RPC client
// in packages/api and TanStack Query (ADR 0007). The `/api/campaign` proxy below is an assumption;
// how the console reaches services is an open decision for R1.2's plan:
//
//   import { campaignClient } from "@open-sirius/api";
//   const api = campaignClient("/api/campaign"); // assumes a console proxy (open, R1.2)
//   const { data } = useQuery({
//     queryKey: ["campaigns"],
//     queryFn: async () => (await (await api.campaigns.$get()).json()).campaigns,
//   });
//   const create = useMutation({ mutationFn: (input) => api.campaigns.$post({ json: input }) });
const SAMPLE_CAMPAIGNS: CampaignRow[] = [
  { id: "cmp-demo0001", advertiserId: "adv-acme", name: "Acme Coffee: morning drive", timezone: "Europe/Bucharest", startsAt: "2027-01-01", endsAt: "2027-01-31" },
  { id: "cmp-demo0002", advertiserId: "adv-orbit", name: "Orbit Telecom: podcast launch", timezone: "UTC", startsAt: "2027-01-15", endsAt: "2027-03-15" },
];

export function CampaignsPage() {
  return (
    <>
      <PageHeader title="Campaigns" />
      <MockNotice>sample rows. Campaigns will be listed and created through campaign-api.</MockNotice>
      <DataTable rows={SAMPLE_CAMPAIGNS} />
    </>
  );
}
