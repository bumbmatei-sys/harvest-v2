import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Flag, Globe, Mail, TriangleAlert } from "lucide-react";
import { StaffCard, StaffInitials, StaffRow, StaffTile } from "@/components/platform/staff-rows";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { getDb } from "@/db/client";
import { planCatalog } from "@/lib/plan-catalog";
import { bioLink } from "@/lib/site-address";
import { AccessError } from "@/server/permissions";
import { staffError } from "@/server/platform/require-staff";
import { ministryDetail } from "@/server/platform/screens";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffScreens"))("ministry")); }

export default async function StaffMinistryPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, run } = await staffPage("/platform/ministries");
  const { id } = await params;
  // Opening a ministry needs a check from the last 15 minutes; the database asks for it.
  const ministry = await run(() => ministryDetail(getDb(), user, id)).catch((error: unknown) => {
    const refusal = staffError(error);
    if (refusal instanceof AccessError && refusal.status === 401) redirect(`/platform/check?next=${encodeURIComponent(`/platform/ministries/${id}`)}`);
    if (refusal instanceof AccessError) notFound();
    throw error;
  });
  if (!ministry) notFound();
  const [t, format] = await Promise.all([getTranslations("StaffScreens.detail"), getFormatter()]);
  const page = ministry.state === "closing" ? t("closing") : ministry.state === "hidden" ? t("hidden") : ministry.handle ? t("open") : t("noPage");
  return <div className="space-y-4 lg:mx-auto lg:w-full lg:max-w-xl">
    <div className="flex flex-col items-center gap-1 text-center">
      <StaffInitials name={ministry.name} size="large" />
      <div className="mt-2"><StaffTitle title={ministry.name} /></div>
      <h2 className="text-[23px] font-bold tracking-tight break-words lg:hidden">{ministry.name}</h2>
      <p className="text-base text-muted-foreground">{t("line", { plan: planCatalog[ministry.plan].label, date: format.dateTime(new Date(ministry.since), { month: "long", day: "numeric" }) })}</p>
    </div>
    <StaffCard data-staff-ministry="">
      <StaffRow lead={<StaffTile colour="blue" icon={Globe} />} title={t("publicPage")} sub={page} href={ministry.handle && ministry.state === "open" ? bioLink(ministry.handle) : undefined} external />
      <StaffRow lead={<StaffTile colour="flag" icon={Flag} />} title={t("problems")} sub={ministry.problems ? t("openCount", { count: ministry.problems }) : t("none")} href={ministry.problems ? "/platform/help" : undefined} />
      <StaffRow lead={<StaffTile colour="orange" icon={TriangleAlert} />} title={t("reports")} sub={ministry.reports ? t("openCount", { count: ministry.reports }) : t("none")} href={ministry.reports ? "/platform/communities" : undefined} />
      <StaffRow lead={<StaffTile colour="green" icon={Mail} />} title={t("contact")} sub={ministry.contact ?? t("none")} href={ministry.contact ? `mailto:${ministry.contact}` : undefined} external />
    </StaffCard>
    <p className="rounded-[20px] bg-foreground/[0.04] px-5 py-3 text-center text-[15px] text-balance text-muted-foreground">{t("note")}</p>
  </div>;
}
