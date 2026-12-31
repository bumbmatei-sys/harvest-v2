import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { StaffCard, StaffInitials, StaffPill, StaffRow } from "@/components/platform/staff-rows";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { Input } from "@/components/ui/input";
import { getDb } from "@/db/client";
import { planCatalog } from "@/lib/plan-catalog";
import { cn } from "@/lib/utils";
import { ministryFilters, ministryList, searchLimited, type MinistryFilter } from "@/server/platform/screens";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffScreens.ministries"))("title")); }

export default async function StaffMinistriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, run } = await staffPage("/platform/ministries");
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.slice(0, 100).trim() : "";
  const filter: MinistryFilter = ministryFilters.find((value) => value === params.filter) ?? "all";
  const shown = Math.min(Math.max(Number(params.page) || 1, 1), 2000);
  const read = (term: string) => run(() => ministryList(getDb(), user, { search: term, filter, offset: (shown - 1) * 50 }));
  // Past the search limit the plain list is shown, with a line saying so.
  const { list, limited } = await read(search).then((list) => ({ list, limited: false }), async (error: unknown) => {
    if (!searchLimited(error)) throw error;
    return { list: await read(""), limited: true };
  });
  const [t, format] = await Promise.all([getTranslations("StaffScreens.ministries"), getFormatter()]);
  const href = (next: { filter?: MinistryFilter; page?: number }) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if ((next.filter ?? filter) !== "all") query.set("filter", next.filter ?? filter);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `/platform/ministries${query.size ? `?${query}` : ""}`;
  };
  return <>
    <StaffTitle title={t("title")} />
    <div className="flex flex-wrap items-center gap-2.5">
      <form action="/platform/ministries" role="search" className="w-full lg:w-[300px]">
        {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
        <Input type="search" name="q" defaultValue={search} maxLength={100} aria-label={t("search")} placeholder={t("search")} enterKeyHint="search"
          className="h-13 rounded-full border-0 bg-card px-4 text-base shadow-soft lg:h-11 lg:text-[15px]" />
      </form>
      <nav aria-label={t("filters")} className="hidden gap-2 lg:flex">{ministryFilters.map((value) => <Link key={value} href={href({ filter: value })} prefetch={false} aria-current={value === filter ? "page" : undefined}
        className={cn("grid min-h-11 place-items-center rounded-full px-4 text-[14.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", value === filter ? "bg-foreground/10" : "bg-card shadow-soft")}>
        {value === "all" ? t("all", { count: list.total }) : t(value)}</Link>)}</nav>
    </div>
    {limited && <p role="alert" className="text-sm font-medium text-destructive">{t("limited")}</p>}
    {list.rows.length === 0 ? <p className="py-8 text-center text-muted-foreground">{t("none")}</p> : <StaffCard data-staff-ministries="">{list.rows.map((row) => {
      const plan = planCatalog[row.plan].label;
      return <StaffRow key={row.id} href={`/platform/ministries/${row.id}`} lead={<StaffInitials name={row.name} />} title={row.name}
        sub={<><span className="lg:hidden">{row.state === "closing" ? t("planClosing", { plan }) : row.state === "hidden" ? t("planHidden", { plan }) : plan}</span>
          <span className="hidden lg:inline">{t("since", { date: format.dateTime(new Date(row.since), { month: "long", day: "numeric" }) })}</span></>}
        trail={<span className="hidden items-center lg:flex"><span className="w-40 text-[14.5px] text-muted-foreground">{plan}</span>
          <span className="flex w-28 justify-end"><StaffPill tone={row.state === "open" ? "green" : "amber"}>{t(row.state === "open" ? "open" : row.state === "closing" ? "stateClosing" : "stateHidden")}</StaffPill></span></span>} />;
    })}</StaffCard>}
    {list.matched > shown * 50 && <Link href={href({ page: shown + 1 })} prefetch={false} className="mx-auto grid min-h-11 w-fit place-items-center rounded-full bg-card px-5 text-[15px] font-medium shadow-soft">{t("more")}</Link>}
  </>;
}
