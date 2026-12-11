/**
 * Code-based TanStack Router routes (ADR 0007: no file-based route generation).
 */
import { Badge } from "@open-sirius/ui";
import { createRootRoute, createRoute, createRouter, Link, Outlet } from "@tanstack/react-router";
import { CampaignsPage } from "./pages/campaigns";
import { OnboardingPage } from "./pages/onboarding";
import { OverviewPage } from "./pages/overview";
import { ReportsPage } from "./pages/reports";

function RootLayout() {
  const link = "rounded-md px-2 py-1.5 text-sm hover:bg-accent";
  const active = { className: "bg-primary text-primary-foreground hover:bg-primary" };
  return (
    <div className="grid min-h-screen grid-cols-[200px_1fr]">
      <nav className="flex flex-col gap-1 border-r bg-card px-3 py-5">
        <div className="mx-2 mb-4 flex items-center gap-2 font-semibold">
          open-sirius <Badge variant="outline">mock</Badge>
        </div>
        <Link to="/" className={link} activeProps={active} activeOptions={{ exact: true }}>
          Overview
        </Link>
        <Link to="/campaigns" className={link} activeProps={active}>
          Campaigns
        </Link>
        <Link to="/reports" className={link} activeProps={active}>
          Reports
        </Link>
        <Link to="/onboarding" className={link} activeProps={active}>
          Onboarding
        </Link>
      </nav>
      <main className="max-w-[1100px] px-8 py-6">
        <Outlet />
      </main>
    </div>
  );
}

const rootRoute = createRootRoute({ component: RootLayout });

const overviewRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: OverviewPage });
const campaignsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/campaigns", component: CampaignsPage });
const reportsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/reports", component: ReportsPage });
const onboardingRoute = createRoute({ getParentRoute: () => rootRoute, path: "/onboarding", component: OnboardingPage });

const routeTree = rootRoute.addChildren([overviewRoute, campaignsRoute, reportsRoute, onboardingRoute]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
