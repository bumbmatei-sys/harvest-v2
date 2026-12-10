import { newsletterRoute } from "@/server/newsletter-route";
import { newsletterDashboardSummary } from "@/server/newsletter-campaigns/analytics-overview";

export const GET = newsletterRoute<{ tenantId: string }>(
  ({ db, user, params }) => newsletterDashboardSummary(db, user, params.tenantId),
  false,
);
