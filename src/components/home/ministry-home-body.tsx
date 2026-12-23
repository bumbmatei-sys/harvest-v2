"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Plus, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCustomizeHomeRequest } from "./customize-home-event";
import { maxFavorites, type HomeGroupId } from "@/lib/home-layout";
import type { MinistryAppId, PhoneTone } from "@/lib/phone-apps";
import { CalendarIcon, ConnectIcon, PeopleIcon, TaskAddIcon } from "@/lib/phone-icons";
import { PhoneQuickCards } from "@/components/phone-nav/phone-quick-cards";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { completeTask } from "./home-focus";
import { HomeGroup, HomeLine, HomeTile } from "./home-group";
import { saveMinistryHomePrefs, type MinistryPrefs } from "./home-prefs";

export type HomeApp = { id: string; label: string; href: string };
export type QuickCard = { id: "tasks" | "followUps" | "messages" | "events"; count: number; sub: string; href: string };
export type WorkRow = { id: string; title: string; subtitle: string; end: string; overdue: boolean; href: string };
export type ProjectRow = { id: string; name: string; subtitle: string; percent: number; href: string };
export type LinkRow = { id: string; title: string; subtitle: string; href: string; kind?: string };

// From 1024px (founder, 22 Dec 2026: desktop gets everything the phone has) the same sections stand in two columns as cards, above the dashboard's
// charts: counts across, Favorites across, then My work, Active projects, Recent and Pinned, the last one across when it would leave a hole.
const columns = cn(
  "lg:grid lg:grid-cols-2 lg:gap-4",
  "lg:[&>*]:col-span-2 lg:[&>section]:col-span-1 lg:[&>section]:mx-0 lg:[&>section]:rounded-[17px] lg:[&>section]:border lg:[&>section]:bg-card lg:[&>section]:px-4 lg:[&>section]:shadow-soft",
  "lg:[&>section[data-home-group=favorites]]:col-span-2 lg:[&>section:not([data-home-group=favorites]):last-of-type:nth-of-type(even)]:col-span-2 lg:[&_[data-home-group=favorites]_ul]:flex-wrap",
);

const quickIcons = { tasks: TaskAddIcon, followUps: PeopleIcon, messages: ConnectIcon, events: CalendarIcon } as const;
const quickTone: Record<QuickCard["id"], PhoneTone> = { tasks: "violet", followUps: "blue", messages: "green", events: "orange" };

/**
 * The ministry Home body on phones (UI rework R2, the founder's navigation reference): four quick cards, then the collapsible Favorites, My work,
 * Active projects, Recent and Pinned groups and a Customize Home sheet. Every tap opens the real screen. A group a member cannot read is not passed in
 * (null) and is left out; one with nothing in it shows a short line. The favorites and which groups are folded are saved per person and ministry.
 */
export function MinistryHomeBody({ tenantId, quick, apps, favorites: initialFavorites, collapsed: initialCollapsed, work, projects, recent, pinned, draft, attention }: {
  tenantId: string; quick: QuickCard[]; apps: HomeApp[]; favorites: MinistryAppId[]; collapsed: HomeGroupId[];
  work: WorkRow[] | null; projects: ProjectRow[] | null; recent: LinkRow[] | null; pinned: LinkRow[] | null;
  /** The draft first-run onboarding just saved, a row under the quick cards (server-rendered). */ draft?: React.ReactNode;
  /** One line that needs the reader (the church listing), under the quick cards. */ attention?: { title: string; subtitle: string; href: string };
}) {
  const t = useTranslations("MinistryHome.body"), router = useRouter();
  const [favorites, setFavorites] = React.useState(initialFavorites), [collapsed, setCollapsed] = React.useState(initialCollapsed);
  const [done, setDone] = React.useState<readonly string[]>([]), [failed, setFailed] = React.useState(false), [customizeSheet, setCustomizing] = React.useState(false), [askClosed, setAskClosed] = React.useState(false), [notSaved, setNotSaved] = React.useState(false);
  const customizeAsked = useCustomizeHomeRequest(() => setCustomizing(true)), customizing = customizeSheet || (customizeAsked && !askClosed);
  const save = (next: MinistryPrefs) => { setNotSaved(false); void saveMinistryHomePrefs(tenantId, next).catch(() => setNotSaved(true)); };
  const open = (id: HomeGroupId) => !collapsed.includes(id);
  const toggle = (id: HomeGroupId, show: boolean) => {
    const next = show ? collapsed.filter((item) => item !== id) : [...collapsed, id];
    setCollapsed(next); save({ collapsedGroups: next });
  };
  const toggleApp = (id: string) => {
    const next = favorites.includes(id as MinistryAppId) ? favorites.filter((item) => item !== id) : favorites.length < maxFavorites ? [...favorites, id as MinistryAppId] : favorites;
    setFavorites(next); save({ favorites: next });
  };
  async function complete(id: string) {
    setFailed(false);
    const ok = await completeTask(tenantId, id).catch(() => false);
    if (!ok) { setFailed(true); return; }
    setDone((rows) => [...rows, id]); router.refresh();
  }
  const shown = favorites.flatMap((id) => apps.filter((app) => app.id === id));
  const empty = (text: string) => <p className="text-muted-foreground flex min-h-12 items-center text-sm">{text}</p>;
  return (
    <div data-ministry-home-body className={cn("flex flex-col gap-1.5", columns)}>
      <PhoneQuickCards data-home-quick="" className="mb-3 lg:mb-0 lg:gap-4" hero attribute="data-home-quick-card"
        cards={quick.map((card) => ({ id: card.id, label: t(`quick.${card.id}`), sub: card.sub, count: card.count, href: card.href, icon: quickIcons[card.id], tone: quickTone[card.id] }))} />
      {draft}
      {attention && <div data-home-attention="" className="mb-2"><HomeLine href={attention.href} title={attention.title} subtitle={attention.subtitle} /></div>}
      {notSaved && <p role="alert" className="text-destructive text-sm">{t("couldNotSavePrefs")}</p>}

      <HomeGroup id="favorites" title={t("favorites")} open={open("favorites")} onOpenChange={(show) => toggle("favorites", show)} action={{ label: t("customizeHome"), onClick: () => setCustomizing(true) }}>
        {shown.length > 0 ? <ul className="flex gap-1 overflow-x-auto pb-1">
          {shown.map((app) => <li key={app.id}><Link href={app.href} data-home-favorite={app.id} className="flex min-h-[66px] min-w-[60px] flex-col items-center gap-[7px] rounded-xl px-1 py-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <HomeTile app={app.id} size="lg" /><span className="whitespace-nowrap">{app.label}</span></Link></li>)}
        </ul> : empty(t("noFavorites"))}
      </HomeGroup>

      {work && <HomeGroup id="myWork" title={t("myWork")} open={open("myWork")} onOpenChange={(show) => toggle("myWork", show)} action={{ label: t("addTask"), href: `/workspaces/${tenantId}/crm/tasks?create=task` }}>
        {work.length > 0 ? <ul>{work.map((row) => {
          const finished = done.includes(row.id);
          return <li key={row.id} data-home-work-row className="flex items-center">
            <button type="button" role="checkbox" aria-checked={finished} aria-label={t("markComplete", { title: row.title })} disabled={finished} onClick={() => void complete(row.id)}
              className="-ms-3 flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <span className={cn("flex size-[19px] items-center justify-center rounded-full border-[1.6px]", finished ? "border-[var(--accent-sage)] bg-[var(--accent-sage)] text-primary-foreground" : "border-muted-foreground/70")}>
                {finished && <Check aria-hidden="true" className="size-3" />}</span>
            </button>
            <div className="-ms-0.5 min-w-0 flex-1"><HomeLine href={row.href} title={row.title} subtitle={row.subtitle} strike={finished} chevron={false}
              end={<span className={cn(row.overdue && "text-destructive font-medium")}>{row.end}</span>} /></div>
          </li>;
        })}</ul> : empty(t("noWork"))}
        {failed && <p role="alert" className="text-destructive pb-2 text-sm">{t("couldNotComplete")}</p>}
      </HomeGroup>}

      {projects && <HomeGroup id="activeProjects" title={t("activeProjects")} open={open("activeProjects")} onOpenChange={(show) => toggle("activeProjects", show)}>
        {projects.length > 0 ? <ul>{projects.map((project) => <li key={project.id} data-home-project>
          <HomeLine href={project.href} title={project.name} subtitle={project.subtitle} left={<HomeTile app="projects" />} end={<span className="font-medium tabular-nums">{t("percent", { value: project.percent })}</span>} />
        </li>)}</ul> : empty(t("noProjects"))}
      </HomeGroup>}

      {recent && <HomeGroup id="recent" title={t("recent")} open={open("recent")} onOpenChange={(show) => toggle("recent", show)}>
        {recent.length > 0 ? <ul>{recent.map((row) => <li key={row.id}><HomeLine href={row.href} title={row.title} subtitle={row.subtitle} /></li>)}</ul> : empty(t("noRecent"))}
      </HomeGroup>}

      {pinned && <HomeGroup id="pinned" title={t("pinned")} open={open("pinned")} onOpenChange={(show) => toggle("pinned", show)}>
        {pinned.length > 0 ? <ul>{pinned.map((row) => <li key={row.id}><HomeLine href={row.href} title={row.title} subtitle={row.subtitle} /></li>)}</ul> : empty(t("noPinned"))}
      </HomeGroup>}

      <PhoneSheet open={customizing} onOpenChange={(value) => { setCustomizing(value); if (!value) setAskClosed(true); }}>
        <PhoneSheetTrigger asChild><button type="button" data-home-customize className="bg-muted text-foreground lg:bg-card mt-3 flex min-h-12 w-full items-center justify-center lg:order-first lg:mt-0 lg:min-h-11 lg:w-auto lg:justify-self-end lg:rounded-full lg:border lg:px-4 lg:text-sm gap-2 rounded-xl text-[15px] font-[550] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <SlidersHorizontal aria-hidden="true" className="size-[15px]" />{t("customizeHome")}</button></PhoneSheetTrigger>
        <PhoneSheetContent title={t("customizeHome")} closeLabel={t("close")}>
          <p className="text-muted-foreground mb-3 text-sm">{t("chooseFavorites")}</p>
          <ul>{apps.map((app) => {
            const chosen = favorites.includes(app.id as MinistryAppId), full = !chosen && favorites.length >= maxFavorites;
            return <li key={app.id}><button type="button" role="checkbox" aria-checked={chosen} disabled={full} onClick={() => toggleApp(app.id)} data-home-customize-app={app.id}
              className={cn(phoneSheetOption, "min-h-14 disabled:opacity-50")}>
              <HomeTile app={app.id} /><span className="flex-1 text-start">{app.label}</span>
              {chosen ? <Check aria-hidden="true" className="text-muted-foreground ms-auto size-[19px]" /> : <Plus aria-hidden="true" className="text-muted-foreground ms-auto size-[17px]" />}</button></li>;
          })}</ul>
          <PhoneSheetClose asChild><button type="button" className="bg-foreground text-background mt-3 flex min-h-12 w-full items-center justify-center rounded-xl text-[15px] font-[600]">{t("done")}</button></PhoneSheetClose>
        </PhoneSheetContent>
      </PhoneSheet>
    </div>
  );
}
