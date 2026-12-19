import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Activity } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { ministryActivity } from "@/server/home-activity";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { AccessState } from "@/components/access-state";
import { HomeActivity } from "@/components/home/home-activity";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("MinistryHome.activity");
  return { title: t("pageTitle") };
}

/**
 * Home › Overview › Activity (Harvest Mobile M3b): what has happened in the ministry lately, newest first, from the prototype's Activity page
 * without its heading paragraph. Every kind in the feed is read behind its own module's permission and switch (`ministryActivity`).
 */
export default async function MinistryActivityPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("MinistryHome.activity");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const page = await ministryActivity(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!page) return <AccessState />;
  return <div data-ministry-activity className="flex flex-col">
    <h1 {...(unifiedNavEnabled() ? { "data-phone-keep": "" } : {})} className="text-page-title mb-1 font-semibold tracking-tight [[data-unified-phone]_&]:max-lg:text-[23px] [[data-unified-phone]_&]:max-lg:font-bold [[data-unified-phone]_&]:max-lg:tracking-[-0.85px]">{t("pageTitle")}</h1>
    {page.rows.length > 0
      ? <HomeActivity tenantId={tenantId} initial={page} />
      : <Empty className="mt-6"><EmptyHeader><EmptyMedia variant="icon"><Activity aria-hidden="true" /></EmptyMedia><EmptyTitle>{t("empty")}</EmptyTitle></EmptyHeader></Empty>}
  </div>;
}
