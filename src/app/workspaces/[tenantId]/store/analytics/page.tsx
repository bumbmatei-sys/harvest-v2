import { StoreTabs } from "@/components/store/store-tabs";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readStoreAnalytics } from "@/server/store-analytics";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { StoreAnalyticsView } from "@/components/store/store-analytics-view";

/**
 * Store > Analytics (Harvest Mobile M8, founder approval of 10 Dec 2026; prototype store.js Analytics, free parts only): owners and admins see the
 * ministry's joins and enrolments over the last 30 days. The read refuses everyone else, who get the no-access state.
 */
export default async function StoreAnalyticsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const t = await getTranslations("StoreAnalytics"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const report = await readStoreAnalytics(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!report) return <AccessState />;
  return <div className="min-w-0 space-y-6">
    <StoreTabs tenantId={tenantId} path="/store/analytics" />
    <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
    <StoreAnalyticsView tenantId={tenantId} report={report} />
  </div>;
}
