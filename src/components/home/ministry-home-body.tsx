"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Check, Plus, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCustomizeHomeRequest } from "./customize-home-event";
import { homeGroupIds, maxFavorites, type HomeGroupId } from "@/lib/home-layout";
import type { MinistryAppId, PhoneTone } from "@/lib/phone-apps";
import { CalendarIcon, ConnectIcon, PeopleIcon, TaskAddIcon } from "@/lib/phone-icons";
import { PhoneQuickCards } from "@/components/phone-nav/phone-quick-cards";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { completeTask } from "./home-focus";
import { ministryToolIcons } from "@/lib/phone-apps";
import { HomeGroup, HomeLine, HomeTile } from "./home-group";
import { resetMinistryHomePrefs, saveMinistryHomePrefs, type MinistryPrefs } from "./home-prefs";

export type HomeApp = { id: string; label: string; href: string };
export type QuickCard = { id: "tasks" | "followUps" | "messages" | "events"; count: number; sub: string; href: string };
export type WorkRow = { id: string; title: string; subtitle: string; end: string; overdue: boolean; href: string };
export type ProjectRow = { id: string; name: string; subtitle: string; percent: number | null; href: string };
export type LinkRow = { id: string; title: string; subtitle: string; href: string; kind?: string };

// From 1024px (founder, 22 Dec 2026: desktop gets everything the phone has) the same sections stand in two columns as cards, above the dashboard's
// charts: counts and Favorites across, then the other groups two by two in the person's order; one left alone goes across (`wideGroups`).
const columns = "lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:[&>*]:col-span-2";
// Its heading reads like every other card's on desktop.
const card = "lg:mx-0 lg:rounded-[17px] lg:border lg:bg-card lg:px-6 lg:shadow-soft lg:[&_h2_button]:text-base lg:[&_h2_button]:font-semibold lg:[&_h2_button]:text-foreground";

/** The groups that take both columns: Favorites, and any other group with no neighbour to share its row. */
export function wideGroups(shown: readonly HomeGroupId[]): ReadonlySet<HomeGroupId> {
  const wide = new Set<HomeGroupId>();
  let waiting: HomeGroupId | null = null;
  for (const id of shown) {
    if (id === "favorites") { if (waiting) wide.add(waiting); waiting = null; wide.add(id); }
    else waiting = waiting ? null : id;
  }
  if (waiting) wide.add(waiting);
  return wide;
}

/** Runs each send after the one before it has settled. */
function oneAtATime() {
  let tail: Promise<unknown> = Promise.resolve();
  return (send: () => Promise<void>) => { const next = tail.then(send); tail = next.catch(() => {}); return next; };
}

const quickIcons = { tasks: TaskAddIcon, followUps: PeopleIcon, messages: ConnectIcon, events: CalendarIcon } as const;
const quickTone: Record<QuickCard["id"], PhoneTone> = { tasks: "violet", followUps: "blue", messages: "green", events: "orange" };

/**
 * The ministry Home body on phones (UI rework R2, the founder's navigation reference): four quick cards, then the collapsible Favorites, My work,
 * Active projects, Recent and Pinned groups and a Customize Home sheet. Every tap opens the real screen. A group a member cannot read is not passed in
 * (null) and is left out; one with nothing in it shows a short line. The favorites and which groups are folded are saved per person and ministry.
 */
export function MinistryHomeBody({ tenantId, quick, apps, favorites: initialFavorites, collapsed: initialCollapsed, order: initialOrder, hidden: initialHidden, defaults, work, projects, recent, pinned, attention, first }: {
  /** "First steps" for a new ministry, above everything else. */ first?: React.ReactNode;
  tenantId: string; quick: QuickCard[]; apps: HomeApp[]; favorites: MinistryAppId[]; collapsed: HomeGroupId[];
  /** The groups in the person's order, the ones they hid, and the favorites Reset goes back to. */ order: HomeGroupId[]; hidden: HomeGroupId[]; defaults: MinistryAppId[];
  work: WorkRow[] | null; projects: ProjectRow[] | null; recent: LinkRow[] | null; pinned: LinkRow[] | null;
  /** One line that needs the reader (the church listing), under the quick cards. */ attention?: { title: string; subtitle: string; href: string };
}) {
  const t = useTranslations("MinistryHome.body"), edit = useTranslations("MinistryHome.edit"), router = useRouter();
  const [favorites, setFavorites] = React.useState(initialFavorites), [collapsed, setCollapsed] = React.useState(initialCollapsed);
  const [order, setOrder] = React.useState(initialOrder), [hidden, setHidden] = React.useState(initialHidden);
  const [done, setDone] = React.useState<readonly string[]>([]), [failed, setFailed] = React.useState(false), [customizeSheet, setCustomizing] = React.useState(false), [askClosed, setAskClosed] = React.useState(false), [notSaved, setNotSaved] = React.useState(false);
  const customizeAsked = useCustomizeHomeRequest(() => setCustomizing(true)), customizing = customizeSheet || (customizeAsked && !askClosed);
  // Closing the sheet gives the focus back to what opened it without scrolling: by itself it went to the button at the end of the Home and took the page there.
  const opener = React.useRef<HTMLElement | null>(null);
  // One save at a time, in the order made: quick taps (a section moved twice) must not reach the server out of order and keep an older choice.
  const [queued] = React.useState(oneAtATime);
  const inTurn = (send: () => Promise<void>) => { setNotSaved(false); queued(send).catch(() => setNotSaved(true)); };
  const save = (next: MinistryPrefs) => inTurn(() => saveMinistryHomePrefs(tenantId, next));
  const open = (id: HomeGroupId) => !collapsed.includes(id);
  const toggle = (id: HomeGroupId, show: boolean) => {
    const next = show ? collapsed.filter((item) => item !== id) : [...collapsed, id];
    setCollapsed(next); save({ collapsedGroups: next });
  };
  const toggleApp = (id: string) => {
    const next = favorites.includes(id as MinistryAppId) ? favorites.filter((item) => item !== id) : favorites.length < maxFavorites ? [...favorites, id as MinistryAppId] : favorites;
    setFavorites(next); save({ favorites: next });
  };
  const show = (id: HomeGroupId, on: boolean) => { const next = on ? hidden.filter((item) => item !== id) : [...hidden, id]; setHidden(next); save({ hiddenGroups: next }); };
  const reset = () => {
    setOrder([...homeGroupIds]); setHidden([]); setCollapsed([]); setFavorites(defaults);
    inTurn(() => resetMinistryHomePrefs(tenantId));
  };
  async function complete(id: string) {
    setFailed(false);
    const ok = await completeTask(tenantId, id).catch(() => false);
    if (!ok) { setFailed(true); return; }
    setDone((rows) => [...rows, id]); router.refresh();
  }
  const shown = favorites.flatMap((id) => apps.filter((app) => app.id === id));
  const empty = (text: string) => <p className="text-muted-foreground flex min-h-12 items-center text-sm">{text}</p>;
  const group = (id: HomeGroupId) => ({ id, title: t(id), open: open(id), onOpenChange: (on: boolean) => toggle(id, on),
    className: cn(card, !wide.has(id) && "lg:!col-span-1", (quiet as readonly HomeGroupId[]).includes(id) && "lg:hidden") });
  // A group the member cannot read is not offered at all.
  const readable: Record<HomeGroupId, boolean> = { favorites: true, myWork: work !== null, activeProjects: projects !== null, recent: recent !== null, pinned: pinned !== null };
  // Customize lists what this member can read; a move swaps with the neighbour they see, so one tap always moves it.
  const listed = order.filter((id) => readable[id]);
  const move = (id: HomeGroupId, by: -1 | 1) => {
    const other = listed[listed.indexOf(id) + by];
    if (!other) return;
    const next = order.map((item) => item === id ? other : item === other ? id : item);
    setOrder(next); save({ groupOrder: next });
  };
  const shownGroups = order.filter((id) => readable[id] && !hidden.includes(id));
  // With nothing opened and nothing pinned, desktop leaves both out rather than showing two empty cards.
  const quiet = !recent?.length && !pinned?.length ? (["recent", "pinned"] as const) : [];
  const wide = wideGroups(shownGroups.filter((id) => !(quiet as readonly HomeGroupId[]).includes(id)));
  const groups: Record<HomeGroupId, React.ReactNode> = {
    favorites: <HomeGroup {...group("favorites")} action={{ label: t("customizeHome"), onClick: () => setCustomizing(true) }}>
      {shown.length > 0 ? <ul className="grid grid-flow-col auto-cols-[calc((100%-12px)/4)] gap-1 overflow-x-auto pb-1 lg:flex lg:flex-wrap">
        {shown.map((app) => <li key={app.id}><Link href={app.href} data-home-favorite={app.id} className="flex min-h-[66px] min-w-0 lg:min-w-[60px] flex-col items-center gap-[7px] rounded-xl px-1 py-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <HomeTile app={app.id} size="lg" soft icon={ministryToolIcons[app.id]} /><span className="whitespace-nowrap text-[min(0.75rem,3.4vw)] tracking-[-0.3px] lg:text-xs lg:tracking-normal">{app.label}</span></Link></li>)}
      </ul> : empty(t("noFavorites"))}
    </HomeGroup>,
    myWork: work && <HomeGroup {...group("myWork")} action={{ label: t("addTask"), href: `/workspaces/${tenantId}/crm/tasks?create=task` }}>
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
    </HomeGroup>,
    activeProjects: projects && <HomeGroup {...group("activeProjects")}>
      {projects.length > 0 ? <ul>{projects.map((project) => <li key={project.id} data-home-project>
        <HomeLine href={project.href} title={project.name} subtitle={project.subtitle} left={<HomeTile app="projects" />}
          end={project.percent !== null ? <span className="font-medium tabular-nums">{t("percent", { value: project.percent })}</span> : undefined} />
      </li>)}</ul> : empty(t("noProjects"))}
    </HomeGroup>,
    recent: recent && <HomeGroup {...group("recent")}>
      {recent.length > 0 ? <ul>{recent.map((row) => <li key={row.id}><HomeLine href={row.href} title={row.title} subtitle={row.subtitle} /></li>)}</ul> : empty(t("noRecent"))}
    </HomeGroup>,
    pinned: pinned && <HomeGroup {...group("pinned")}>
      {pinned.length > 0 ? <ul>{pinned.map((row) => <li key={row.id}><HomeLine href={row.href} title={row.title} subtitle={row.subtitle} /></li>)}</ul> : empty(t("noPinned"))}
    </HomeGroup>,
  };
  return (
    <div data-ministry-home-body className={cn("flex flex-col gap-1.5", columns)}>
      {first}
      <PhoneQuickCards data-home-quick="" className="mb-3 lg:mb-0 lg:gap-4 lg:[&_[data-home-quick-card]]:shadow-soft" hero attribute="data-home-quick-card"
        cards={quick.map((card) => ({ id: card.id, label: t(`quick.${card.id}`), sub: card.sub, count: card.count, href: card.href, icon: quickIcons[card.id], tone: quickTone[card.id] }))} />
      {attention && <div data-home-attention="" className="mb-2"><HomeLine href={attention.href} title={attention.title} subtitle={attention.subtitle} /></div>}
      {notSaved && <p role="alert" className="text-destructive text-sm">{t("couldNotSavePrefs")}</p>}

      {shownGroups.map((id) => <React.Fragment key={id}>{groups[id]}</React.Fragment>)}

      <PhoneSheet open={customizing} onOpenChange={(value) => { setCustomizing(value); if (!value) setAskClosed(true); }}>
        <PhoneSheetTrigger asChild><button type="button" data-home-customize className="bg-muted text-foreground mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-[550] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden">
          <SlidersHorizontal aria-hidden="true" className="size-[15px]" />{t("customizeHome")}</button></PhoneSheetTrigger>
        <PhoneSheetContent title={t("customizeHome")} closeLabel={t("close")} onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }} onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus({ preventScroll: true }); }}>
          <h3 className="text-muted-foreground mb-1 text-sm">{t("sections")}</h3>
          <ul className="mb-4">{listed.map((id, index) => {
            return <li key={id} data-home-customize-group={id} className="flex min-h-12 items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{t(id)}</span>
              <Button type="button" variant="ghost" size="icon" className="size-11" disabled={index === 0} aria-label={edit("moveUp", { name: t(id) })} onClick={() => move(id, -1)}><ArrowUp aria-hidden="true" /></Button>
              <Button type="button" variant="ghost" size="icon" className="size-11" disabled={index === listed.length - 1} aria-label={edit("moveDown", { name: t(id) })} onClick={() => move(id, 1)}><ArrowDown aria-hidden="true" /></Button>
              <Switch checked={!hidden.includes(id)} onCheckedChange={(on) => show(id, on)} aria-label={t("showSection", { name: t(id) })} />
            </li>; })}</ul>
          <h3 className="text-muted-foreground mb-1 text-sm">{t("favorites")}</h3>
          <ul>{apps.map((app) => {
            const chosen = favorites.includes(app.id as MinistryAppId), full = !chosen && favorites.length >= maxFavorites;
            return <li key={app.id}><button type="button" role="checkbox" aria-checked={chosen} disabled={full} onClick={() => toggleApp(app.id)} data-home-customize-app={app.id}
              className={cn(phoneSheetOption, "min-h-14 disabled:opacity-50")}>
              <HomeTile app={app.id} icon={ministryToolIcons[app.id]} /><span className="flex-1 text-start">{app.label}</span>
              {chosen ? <Check aria-hidden="true" className="text-muted-foreground ms-auto size-[19px]" /> : <Plus aria-hidden="true" className="text-muted-foreground ms-auto size-[17px]" />}</button></li>;
          })}</ul>
          <Button type="button" variant="ghost" className="mt-2 h-11 w-full" data-home-reset="" onClick={reset}>{edit("reset")}</Button>
          <PhoneSheetClose asChild><Button type="button" className="mt-3 min-h-12 w-full rounded-xl text-[15px] font-[600]">{t("done")}</Button></PhoneSheetClose>
        </PhoneSheetContent>
      </PhoneSheet>
    </div>
  );
}
