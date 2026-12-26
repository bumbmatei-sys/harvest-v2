import { StoreTabs } from "@/components/store/store-tabs";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { PlanAdminList } from "@/components/bible/plan-admin-list";
import { uuidInput } from "@/lib/contact-input";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { listMinistryReadingPlans } from "@/server/reading-plans";

export async function generateMetadata() { return { title: (await getTranslations("ReadingPlanEditor"))("title") }; }

export default async function ReadingPlansPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!bibleScreensEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const plans = await listMinistryReadingPlans(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!plans) return <AccessState />;
  return <div className="min-w-0 space-y-6">
    <StoreTabs tenantId={tenantId} path="/reading-plans" />
    <PlanAdminList base={`/workspaces/${tenantId}/reading-plans`} plans={plans.map((plan) => ({ id: plan.id, title: plan.draft.title, days: plan.draft.days.length, status: plan.status }))} />
  </div>;
}
