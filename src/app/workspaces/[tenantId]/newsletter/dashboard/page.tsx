import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { newsletterEnabled } from "@/server/newsletter";
import { audienceOverview } from "@/server/newsletter-audience";
import { analyticsUnavailable, newsletterAnalyticsOverview, newsletterDashboardSummary } from "@/server/newsletter-campaigns/analytics-overview";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { AnalyticsView } from "@/components/newsletter/analytics-view";
import { NewsletterDashboardScreen } from "@/components/newsletter/phone-newsletter-dashboard";
import { Alert, AlertDescription } from "@/components/ui/alert";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("NewsletterPhone.dashboard");
  return { title: t("title") };
}

/**
 * Harvest Mobile M7b: the phone Newsletter Dashboard (prototype dashboard('Newsletter')). Same gate and role check as Analytics, the last 30 days
 * of the read-only analytics overview and the recent sends summary. Desktop has no dashboard page and shows Analytics here.
 */
export default async function NewsletterDashboardPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!newsletterEnabled()) notFound();
  const t = await getTranslations("NewsletterAnalytics");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  if (!can(workspace.role, "newsletter:analytics")) return <Alert><AlertDescription>{t("noAccess")}</AlertDescription></Alert>;
  const unavailable = (error: unknown) => { if (analyticsUnavailable(error)) return null; throw error; };
  let audienceRead: ReturnType<typeof audienceOverview> | undefined;
  const audience = () => (audienceRead ??= audienceOverview(db, session.user.id, tenantId));
  const [overview, summary] = await Promise.all([
    newsletterAnalyticsOverview(db, session.user.id, tenantId, 30, undefined, { audience }).catch(unavailable),
    newsletterDashboardSummary(db, session.user.id, tenantId, undefined, { audience }).catch(unavailable),
  ]);
  if (!overview || !summary) return <Alert><AlertDescription>{t("unavailable")}</AlertDescription></Alert>;
  return <NewsletterDashboardScreen tenantId={tenantId} overview={overview} recent={summary.recentCampaigns} desktop={<AnalyticsView tenantId={tenantId} overview={overview} />} />;
}
