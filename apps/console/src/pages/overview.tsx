import { DataTable, MockNotice, PageHeader } from "@open-sirius/ui";
import { useQuery } from "@tanstack/react-query";
import type { ServicesResponse } from "../app";

export function OverviewPage() {
  const { data, isPending, error } = useQuery({
    queryKey: ["services"],
    queryFn: async (): Promise<ServicesResponse> => {
      const res = await fetch("/api/services");
      if (!res.ok) throw new Error(`GET /api/services failed: ${res.status}`);
      return res.json();
    },
  });

  return (
    <>
      <PageHeader title="Overview" />
      <MockNotice>
        service status is hard-coded. The console will probe each service's /readyz (ARCHITECTURE.md "Apps").
      </MockNotice>
      {isPending && <p className="text-sm text-muted-foreground">Loading services…</p>}
      {error && <p className="text-sm text-muted-foreground">Could not load services: {error.message}</p>}
      {data && <DataTable rows={data.services} columns={["name", "url", "status"]} />}
    </>
  );
}
