/**
 * Console backend: the operator UI's own small API, mounted under /api by src/index.ts.
 */
import { SERVICES, serviceUrl, type ServiceName } from "@open-sirius/config";
import { createService } from "@open-sirius/obs";

export type ServiceInfo = {
  name: ServiceName;
  url: string;
  status: string;
};

export interface ServicesResponse {
  services: ServiceInfo[];
}

const { app: service, log } = createService("console");

const app = service.get("/api/services", (c) => {
  // MOCK(R0.5): hard-coded status. Real: probes each service's GET /readyz and reports up or down
  // (ARCHITECTURE.md#apps).
  const services: ServiceInfo[] = SERVICES.map((name) => ({ name, url: serviceUrl(name), status: "unknown (mock)" }));
  return c.json({ services } satisfies ServicesResponse);
});

export { app, log };
