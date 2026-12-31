import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { BookOpen, Church, Clock, Flag, Heart, List, Sparkles, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import { StaffHero } from "@/components/platform/staff-home";
import { StaffCard, StaffPill, StaffRow, StaffSection, StaffTile, type TileColour } from "@/components/platform/staff-rows";
import { getDb } from "@/db/client";
import { planCatalog, planIds, type PlanId } from "@/lib/plan-catalog";
import { roleAllows } from "@/lib/staff-roles";
import { optionalSession } from "@/server/page-session";
import { homeCounts, type HomeCounts } from "@/server/platform/screens";
import { staffMenu } from "@/server/platform/staff-menu";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffScreens.home"))("title")); }

const planColours: Record<PlanId, string> = { free: "var(--hv-tile-slate)", starter: "var(--hv-tile-blue)", pro: "var(--hv-tile-green)", organization: "var(--hv-tile-orange)" };

export default async function StaffHomePage() {
  const { role, user, run } = await staffPage("/platform/home");
  const [counts, menu, session, t, format] = await Promise.all([run(() => homeCounts(getDb(), user)), staffMenu(role), optionalSession(), getTranslations("StaffScreens.home"), getFormatter()]);
  const open = (id: string) => menu.find((item) => item.id === id);
  const firstName = (session?.user.name ?? "").trim().split(/\s+/)[0] ?? "";
  const waiting = ([
    { id: "help", icon: Flag, colour: "flag", title: t("problems"), sub: counts.stuck ? t("stuck", { count: counts.stuck }) : null, count: counts.problems },
    { id: "reports", icon: Users, colour: "violet", title: t("communities"), count: counts.communities },
    { id: "churches", icon: Church, colour: "blue", title: t("churches"), count: counts.churches },
    { id: "giving", icon: Heart, colour: "green", title: t("giving"), count: counts.giving },
    { id: "reading-plans", icon: BookOpen, colour: "orange", title: t("plans"), count: counts.readingPlans },
  ] as { id: string; icon: LucideIcon; colour: TileColour; title: string; sub?: string | null; count: number }[]).filter((row) => open(row.id));
  const rows: { id: string; icon: LucideIcon; colour: TileColour; sub?: string | null }[] = [
    { id: "news", icon: Sparkles, colour: "blue", sub: counts.lastNews ? t("lastNews", { date: format.dateTime(new Date(counts.lastNews), { month: "long", day: "numeric" }) }) : null },
    { id: "issues", icon: TriangleAlert, colour: "orange", sub: t("open", { count: counts.knownIssues }) },
    ...(roleAllows(role, "team") ? [{ id: "team", icon: Users, colour: "green" as const, sub: t("people", { count: counts.team }) }] : []),
    { id: "history", icon: Clock, colour: "slate" },
    // The staff pages the drawing has no row for stay reachable on a phone.
    { id: "listings", icon: List, colour: "slate" }, { id: "directory", icon: List, colour: "slate" }, { id: "totals", icon: List, colour: "slate" },
  ];
  const harvest = rows.filter((row) => open(row.id));
  const harvestRow = (row: (typeof rows)[number]) => <StaffRow key={row.id} href={open(row.id)!.href} lead={<StaffTile colour={row.colour} icon={row.icon} />} title={open(row.id)!.label} sub={row.sub} />;
  return <>
    {/* The drawing starts with the picture; the title is for screen readers. */}
    <h1 className="sr-only">{t("title")}</h1>
    <StaffHero name={firstName} waiting={waiting.reduce((sum, row) => sum + row.count, 0)} />
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
      <StaffSection label={t("waiting")} data-staff-waiting="">
        <StaffCard>{waiting.map((row) => <StaffRow key={row.id} href={open(row.id)!.href} lead={<StaffTile colour={row.colour} icon={row.icon} />} title={row.title} sub={row.sub}
          trail={<StaffPill tone={row.count ? "blue" : "grey"}>{row.count}</StaffPill>} />)}</StaffCard>
      </StaffSection>
      <div className="space-y-5 lg:space-y-4">
        <StaffSection label={t("ministries")}><PlanCard counts={counts} line={t("ministriesLine", { count: counts.ministries, new: counts.newThisWeek })} /></StaffSection>
        <StaffSection label={t("harvest")} className="lg:hidden"><StaffCard>{harvest.map(harvestRow)}</StaffCard></StaffSection>
        <StaffCard className="hidden lg:block">{harvest.filter((row) => row.id === "issues" || row.id === "news").reverse().map(harvestRow)}</StaffCard>
      </div>
    </div>
  </>;
}

function PlanCard({ counts, line }: { counts: HomeCounts; line: string }) {
  return <Link href="/platform/ministries" prefetch={false} className="block rounded-[20px] bg-card p-4 shadow-soft outline-none focus-visible:ring-2 focus-visible:ring-ring" data-staff-plans="">
    <p className="flex items-baseline gap-2"><b className="text-[32px] leading-none font-semibold tracking-tight">{counts.ministries}</b> <span className="text-[15px] text-muted-foreground">{line}</span></p>
    <span aria-hidden="true" className="mt-4 mb-3 flex h-2.5 gap-1">{planIds.filter((id) => counts.plans[id] > 0).map((id) => <i key={id} className="block min-w-3 rounded-full" style={{ flexGrow: counts.plans[id], background: planColours[id] }} />)}</span>
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">{planIds.map((id) => <li key={id} className="flex items-center gap-2">
      <i aria-hidden="true" className="size-2 rounded-full" style={{ background: planColours[id] }} /><span className="flex-1">{planCatalog[id].label}</span><b>{counts.plans[id]}</b></li>)}</ul>
  </Link>;
}
