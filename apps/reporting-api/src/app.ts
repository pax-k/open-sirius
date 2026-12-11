import { type DeliveryRow, type DeliverySource, reportingRoutes } from "@open-sirius/api";
import { createService } from "@open-sirius/obs";

// MOCK(R0.5): /readyz always reports ready. Real: readiness checks the stores this app reads and writes (ARCHITECTURE.md#apps).
const { app, log } = createService("reporting-api");

// MOCK(R1.9): three hard-coded rows; `from` and `to` are ignored. Real: queries the hourly and daily
// ClickHouse rollups built from `beacons.clean` (ARCHITECTURE.md#data).
const DUMMY_ROWS: DeliveryRow[] = [
  { date: "2027-01-01", lineItemId: "li-mock-1", impressions: 12000, completes: 10800, spendMicros: 180_000_000 },
  { date: "2027-01-01", lineItemId: "li-mock-2", impressions: 8000, completes: 6400, spendMicros: 96_000_000 },
  { date: "2027-01-02", lineItemId: "li-mock-1", impressions: 11500, completes: 10350, spendMicros: 172_500_000 },
];

const dummySource: DeliverySource = {
  delivery: async () => DUMMY_ROWS,
};

app.route("/", reportingRoutes(dummySource));

export { app, log };
