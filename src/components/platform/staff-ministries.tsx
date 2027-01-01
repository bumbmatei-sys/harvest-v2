"use client";
/** Harvest-owned composition of the team rows (harvest-team `mins`, `dmins`). Notes: docs/ui-sources/harvest-team-check.md. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { StaffCard, StaffInitials, StaffPill, StaffRow } from "@/components/platform/staff-rows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { planCatalog } from "@/lib/plan-catalog";
import { cn } from "@/lib/utils";
import type { MinistryFilter, MinistryList } from "@/server/platform/screens";

const filters: MinistryFilter[] = ["all", "paying", "closing", "hidden"];
const address = (filter: MinistryFilter, page = 1) => {
  const query = new URLSearchParams();
  if (filter !== "all") query.set("filter", filter);
  if (page > 1) query.set("page", String(page));
  return `/platform/ministries${query.size ? `?${query}` : ""}`;
};
const more = "mx-auto grid min-h-11 w-fit place-items-center rounded-full bg-card px-5 text-[15px] font-medium shadow-soft";

/** The list the page read, and over it the answer to a search. The words stay in this component: never in the address. */
export function StaffMinistries({ filter, page, list }: { filter: MinistryFilter; page: number; list: MinistryList }) {
  const t = useTranslations("StaffScreens.ministries"), format = useFormatter(), router = useRouter();
  const [text, setText] = useState(""), [asked, setAsked] = useState({ search: "", offset: 0 });
  const [found, setFound] = useState<MinistryList | null>(null), [notice, setNotice] = useState<"limited" | "failed" | null>(null);
  const latest = useRef(0), cards = useRef<HTMLDivElement>(null), firstNew = useRef<number | null>(null);
  // After "Show more" the keyboard goes to the first row it added.
  useEffect(() => {
    if (firstNew.current === null) return;
    const link = cards.current?.querySelectorAll<HTMLAnchorElement>("li a")[firstNew.current];
    // Brought to the middle, so what came after it shows too.
    if (link) { link.focus({ preventScroll: true }); link.scrollIntoView({ block: "center" }); firstNew.current = null; }
  }, [found]);
  useEffect(() => {
    const turn = ++latest.current;
    if (!asked.search) return;
    void fetch("/api/platform/ministries/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...asked, filter }) })
      .then(async (response) => {
        if (turn !== latest.current) return;
        if (response.status === 401) { router.push("/platform/check?next=/platform/ministries"); return; }
        setNotice(response.ok ? null : response.status === 429 ? "limited" : "failed");
        const next = response.ok ? await response.json() as MinistryList : null;
        // Further rows of the same search are added under the ones shown; a refusal leaves those where they are.
        setFound((shown) => !asked.offset ? next : !shown || !next ? shown : { ...next, rows: [...shown.rows, ...next.rows.filter((row) => !shown.rows.some((have) => have.id === row.id))] });
      }).catch(() => { if (turn === latest.current) { setNotice("failed"); if (!asked.offset) setFound(null); } });
  }, [asked, filter, router]);
  const searching = Boolean(asked.search && found);
  const shown = searching ? found! : list;
  const offset = (page - 1) * 50, further = searching ? shown.matched > shown.rows.length : shown.matched > offset + 50;

  return <>
    <div className="flex flex-wrap items-center gap-2.5">
      <form role="search" className="w-full lg:w-[300px]" onSubmit={(event) => {
        event.preventDefault();
        const search = text.trim();
        setNotice(null); firstNew.current = null; if (!search) setFound(null);
        setAsked({ search, offset: 0 });
      }}>
        <Input type="search" value={text} onChange={(event) => setText(event.target.value)} maxLength={100} aria-label={t("search")} placeholder={t("search")} enterKeyHint="search"
          className="h-13 rounded-full border-0 bg-card px-4 text-base shadow-soft lg:h-11 lg:text-[15px]" />
      </form>
      <nav aria-label={t("filters")} className="hidden gap-2 lg:flex">{filters.map((value) => <Link key={value} href={address(value)} prefetch={false} aria-current={value === filter ? "page" : undefined}
        onClick={() => setAsked((current) => ({ ...current, offset: 0 }))}
        className={cn("grid min-h-11 place-items-center rounded-full px-4 text-[14.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", value === filter ? "bg-foreground/10" : "bg-card shadow-soft")}>
        {value === "all" ? t("all", { count: list.total }) : t(value)}</Link>)}</nav>
    </div>
    {notice && <p role="alert" className="text-sm font-medium text-destructive">{t(notice)}</p>}
    {shown.rows.length === 0 ? <p className="py-8 text-center text-muted-foreground">{t("none")}</p> : <div ref={cards}><StaffCard data-staff-ministries="">{shown.rows.map((row) => {
      const plan = planCatalog[row.plan].label;
      return <StaffRow key={row.id} href={`/platform/ministries/${row.id}`} lead={<StaffInitials name={row.name} />} title={row.name}
        sub={<><span className="lg:hidden">{row.state === "closing" ? t("planClosing", { plan }) : row.state === "hidden" ? t("planHidden", { plan }) : plan}</span>
          <span className="hidden lg:inline">{t("since", { date: format.dateTime(new Date(row.since), { month: "long", day: "numeric" }) })}</span></>}
        trail={<span className="hidden items-center lg:flex"><span className="w-40 text-[14.5px] text-muted-foreground">{plan}</span>
          <span className="flex w-28 justify-end"><StaffPill tone={row.state === "open" ? "green" : "amber"}>{t(row.state === "open" ? "open" : row.state === "closing" ? "stateClosing" : "stateHidden")}</StaffPill></span></span>} />;
    })}</StaffCard></div>}
    {further && (searching
      ? <Button type="button" variant="ghost" className={more} onClick={() => { firstNew.current = shown.rows.length; setAsked({ ...asked, offset: shown.rows.length }); }}>{t("more")}</Button>
      : <Link href={address(filter, page + 1)} prefetch={false} className={more}>{t("more")}</Link>)}
  </>;
}
