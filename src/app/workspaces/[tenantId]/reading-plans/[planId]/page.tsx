import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { PlanEditor } from "@/components/bible/plan-editor";
import { uuidInput } from "@/lib/contact-input";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { listMinistryReadingPlans } from "@/server/reading-plans";

export async function generateMetadata() { return { title: (await getTranslations("ReadingPlanEditor"))("title") }; }

// `new` opens an empty plan; the first save creates it.
export default async function ReadingPlanPage({ params }: { params: Promise<{ tenantId: string; planId: string }> }) {
  if (!bibleScreensEnabled()) notFound();
  const session = await pageSession(), { tenantId, planId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const plans = await listMinistryReadingPlans(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!plans) return <AccessState />;
  const plan = plans.find((item) => item.id === planId);
  if (!plan && planId !== "new") notFound();
  return <PlanEditor key={planId} tenantId={tenantId} initial={plan ?? null} />;
}
