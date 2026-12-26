"use client";
/* eslint-disable @next/next/no-img-element -- images are short signed redirects from the server */
import { useAppBase } from "@/components/public-ministry/app-base";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, Heart, MapPin, Share2, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/event-view";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyButton } from "@/components/copy-button";
import { FollowButton } from "@/components/public-ministry/follow-button";
import { PublicRsvp } from "@/components/public-ministry/public-rsvp";
import { eventMatches, eventParts, initialsOf, type EventFilter, type PublicEvent, type PublicMinistryModel } from "@/lib/public-ministry";
import { cn } from "@/lib/utils";

const card = "overflow-hidden rounded-[19px] border border-border bg-card";
const link = "inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const tabs = ["overview", "about", "events"] as const;
type Tab = typeof tabs[number];

/** The page frame shared by the ministry page and the give flow: header with back/leaf, share and Give, then the content, then the floating pill. */
export function PublicFrame({ title, back, share, shareUrl, children, pill, giveHref, handle, centered = false }: {
  /** The title sits in the middle on a phone (a detail screen, between Back and Share). */ centered?: boolean; title: string; back?: string | (() => void); share: string; shareUrl: string; children: React.ReactNode; pill: React.ReactNode; giveHref?: string | null; handle: string;
}) {
  const t = useTranslations("PublicMinistry");
  const [open, setOpen] = useState(false);
  return <div data-public-ministry className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto max-w-[760px] px-4 pb-28">
      <header className="flex h-[65px] items-center gap-2.5">
        {back ? typeof back === "string"
          ? <a href={back} aria-label={t("back")} className="flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><ChevronRight className="size-5 rotate-180" aria-hidden="true" /></a>
          : <button type="button" onClick={back} aria-label={t("back")} className="flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><ChevronRight className="size-5 rotate-180" aria-hidden="true" /></button>
          : <Sprout className="size-5" aria-hidden="true" />}
        <strong className={cn("min-w-0 flex-1 text-lg tracking-[-.7px]", centered && "max-sm:text-center")}>{title}</strong>
        <button type="button" aria-label={share} onClick={() => setOpen(true)} className="flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Share2 className="size-[21px]" aria-hidden="true" /></button>
        {giveHref && !back && <a href={giveHref} className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("give")}</a>}
      </header>
      {children}
    </div>
    <footer className="fixed bottom-[calc(10px+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-[calc(100%-24px)] max-w-[728px] -translate-x-1/2 items-center gap-2.5 rounded-[30px] border border-border bg-card/95 py-2 pr-2 pl-[17px] shadow-soft backdrop-blur-xl">{pill}</footer>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-sm:top-auto max-sm:bottom-0 max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none">
      <DialogHeader><DialogTitle>{t("shareTitle")}</DialogTitle><DialogDescription className="sr-only">{t("shareBody")}</DialogDescription></DialogHeader>
      <div className="flex items-center gap-2"><Input readOnly aria-label={t("shareTitle")} value={shareUrl} className="min-h-11" data-handle={handle} onFocus={(e) => e.currentTarget.select()} /><CopyButton value={shareUrl} label={t("copyLink")} /></div>
    </DialogContent></Dialog>
  </div>;
}

export function Logo({ model, size }: { model: PublicMinistryModel; size: string }) {
  const t = useTranslations("PublicMinistry");
  return model.logoUrl ? <img src={model.logoUrl} alt={t("logoAlt", { name: model.name })} className={cn(size, "rounded-[19px] border-4 border-card bg-primary object-cover")} />
    : <span aria-hidden="true" className={cn(size, "flex items-center justify-center rounded-[19px] border-4 border-card bg-primary font-semibold text-primary-foreground")}>{initialsOf(model.name)}</span>;
}

function EventRow({ event, onOpen }: { event: PublicEvent; onOpen: () => void }) {
  const locale = useLocale(), p = eventParts(event, locale), t = useTranslations("PublicMinistry");
  return <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center gap-[13px] border-t border-border p-[15px] text-left first:border-t-0 outline-none focus-visible:bg-muted focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 max-sm:gap-2.5 max-sm:p-[13px]">
    <span className="grid h-[57px] w-[50px] shrink-0 place-items-center rounded-[13px] bg-secondary p-[7px] text-[21px] leading-[1.1] text-primary"><b className="text-xs font-bold tracking-[1.1px]">{p.month}</b>{p.day}</span>
    <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold leading-snug tracking-[-.25px]">{event.title}</span>
      <span className="mt-1 block text-xs text-muted-foreground">{t("eventMeta", { time: p.time, place: event.online ? t("online") : event.location ?? t("inPerson") })}</span></span>
    <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
  </button>;
}

export function MinistryPage({ model, followOpen = false }: { model: PublicMinistryModel; /** Whether following is switched on here. */ followOpen?: boolean }) {
  const t = useTranslations("PublicMinistry"), locale = useLocale(), app = useAppBase();
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState<EventFilter>("all");
  const [open, setOpen] = useState<PublicEvent | null>(null);
  const visible = model.events.filter((e) => eventMatches(e, tab === "events" ? filter : "all"));
  const shown = tab === "overview" ? visible.slice(0, 2) : visible;
  const go = (next: Tab) => { setTab(next); document.getElementById("pm-tabs")?.scrollIntoView({ block: "start" }); };
  const longAbout = model.about.length > 220;
  const pill = <><div className="min-w-0 flex-1"><b className="block truncate text-[13px] max-sm:text-xs">{model.name}</b><span className="block text-xs text-muted-foreground">{t("handle", { handle: model.handle })}</span></div>
    {model.giveHref && <a href={model.giveHref} className="inline-flex min-h-11 min-w-[108px] items-center justify-center gap-1.5 rounded-3xl bg-primary font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Heart className="size-[19px]" aria-hidden="true" />{t("give")}</a>}</>;
  return <PublicFrame title={t("harvest")} share={t("share")} shareUrl={model.shareUrl} pill={pill} giveHref={model.giveHref} handle={model.handle}>
    <main id="main-content">
      <div className={cn(card, "my-3")}>
        {model.coverUrl ? <img src={model.coverUrl} alt="" className="block h-auto w-full object-cover" style={{ aspectRatio: "400 / 148" }} />
          : <div aria-hidden="true" className="w-full bg-linear-to-b from-primary/30 to-secondary" style={{ aspectRatio: "400 / 148" }} />}
        <div className="p-4 sm:p-6">
          <div className="-mt-[49px] sm:-mt-[62px]"><Logo model={model} size="relative size-[61px] sm:size-[76px] text-xl" /></div>
          <h1 className="font-bold mt-2.5 mb-1 text-[clamp(23px,5vw,32px)] leading-tight tracking-[-1px]">{model.name}</h1>
          <small className="block text-xs text-muted-foreground">{t("handle", { handle: model.handle })}</small>
          {model.tagline && <p className="my-2.5 text-muted-foreground">{model.tagline}</p>}
          {followOpen && <FollowButton handle={model.handle} signInHref={model.signedIn ? undefined : `${app}/sign-in?next=${encodeURIComponent(`/@${encodeURIComponent(model.handle)}/ministry`)}`} />}
          {model.location && <div className="mt-3.5 flex flex-wrap gap-x-3.5 gap-y-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden="true" />{model.location}</span></div>}
        </div>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-0">
        <div id="pm-tabs" className="sticky top-0 z-20 -mx-4 mt-1.5 border-b border-border bg-background px-4">
          <TabsList aria-label={t("tabsLabel")} className="w-full max-lg:my-0 max-lg:py-0">
            {tabs.map((id) => <TabsTrigger key={id} value={id} className="min-w-11 max-lg:my-0">{t(id)}</TabsTrigger>)}
          </TabsList>
        </div>
        {tabs.map((id) => <TabsContent key={id} value={id} className="mt-1 outline-none">
          {id !== "events" && Boolean(model.about) && <section className={cn(card, "my-3 p-4 sm:p-6")}><h2 className="font-bold text-[19px] tracking-[-.6px]">{t("aboutUs")}</h2>
            <p className={cn("my-2.5 whitespace-pre-line text-muted-foreground", id === "overview" && longAbout && "line-clamp-4")}>{model.about}</p>
            {id === "overview" && longAbout && <button type="button" className={link} onClick={() => go("about")}>{t("readMore")}<ChevronRight className="size-4" aria-hidden="true" /></button>}</section>}
          {id !== "about" && model.events.length > 0 && <>
            <div className="mt-[22px] mb-2.5 flex items-center"><h2 className="font-bold flex-1 text-[19px] tracking-[-.6px]">{id === "events" ? t("events") : t("upcoming")}</h2>
              {id === "overview" && model.events.length > 2 && <button type="button" className={link} onClick={() => go("events")}>{t("viewAll")}<ChevronRight className="size-4" aria-hidden="true" /></button>}</div>
            {id === "events" && <div role="group" aria-label={t("filterLabel")} className="my-3 flex gap-1 rounded-[14px] bg-muted p-1">
              {(["all", "inPerson", "online"] as const).map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={cn("min-h-11 flex-1 rounded-[11px] border border-transparent px-2 text-[13px] font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", filter === f && "border-border bg-card shadow-xs")}>{t(f)}</button>)}</div>}
            <div className={card}>{shown.length ? shown.map((e) => <EventRow key={e.id} event={e} onOpen={() => setOpen(e)} />) : <p className="p-4 text-muted-foreground">{t("noEvents")}</p>}</div></>}
          {model.giveHref && <section className="my-3 rounded-[19px] bg-secondary p-4 text-foreground sm:p-6"><h2 className="font-bold text-[19px] tracking-[-.6px]">{t("partner")}</h2>
            <p className="my-2.5 text-muted-foreground">{t("partnerBody", { name: model.name })}</p>
            <a href={model.giveHref} className={cn(link, "text-foreground")}>{t("exploreGiving")}<ChevronRight className="size-4" aria-hidden="true" /></a></section>}
        </TabsContent>)}
      </Tabs>
      <small className="mt-2 block text-center text-xs text-muted-foreground">{t("poweredBy")}</small>
    </main>
    <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
      <DialogContent className="max-sm:top-auto max-sm:bottom-0 max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[30px]">
        {open && <EventSheet event={open} locale={locale} model={model} />}
      </DialogContent>
    </Dialog>
  </PublicFrame>;
}

/** The event's description, counts and RSVP: the body of the sheet on the page and of the event page. */
/** The other dates of a repeating event, under the answer: the next few, the rest on request. A cancelled date stays, struck through, without a page. */
function OtherDates({ event, model }: { event: PublicEvent; model: PublicMinistryModel }) {
  const t = useTranslations("PublicMinistry"), locale = useLocale(), [all, setAll] = useState(false);
  const others = event.dates?.filter((date) => date.slug !== event.slug) ?? [];
  if (!others.length) return null;
  return <nav aria-label={t("otherDates")} className="flex flex-wrap gap-2">
    {(all ? others : others.slice(0, 4)).map((date) => date.cancelled
      ? <span key={date.slug} className="inline-flex min-h-11 items-center rounded-md border border-border px-4 text-sm text-muted-foreground line-through">
        <span className="sr-only">{t("dateCancelled", { date: formatDay(date.startsAt, event.timeZone, locale) })}</span><span aria-hidden="true">{formatDay(date.startsAt, event.timeZone, locale)}</span></span>
      : <Button key={date.slug} asChild variant="outline" className="min-h-11">
        <a href={`/@${encodeURIComponent(model.handle)}/events/${encodeURIComponent(date.slug)}`}>{formatDay(date.startsAt, event.timeZone, locale)}</a></Button>)}
    {!all && others.length > 4 && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAll(true)}>{t("showAllDates")}</Button>}
  </nav>;
}

export function EventBody({ event, model, ended = false }: { event: PublicEvent; model: PublicMinistryModel; ended?: boolean }) {
  const t = useTranslations("PublicMinistry"), app = useAppBase();
  const path = `/@${encodeURIComponent(model.handle)}/events/${encodeURIComponent(event.slug)}`;
  return <>
    {event.description && <p className="whitespace-pre-line text-muted-foreground">{event.description}</p>}
    {event.repeats && <p className="text-muted-foreground">{t("repeats", { frequency: event.repeats })}</p>}
    {event.going !== null && <small className="block text-xs text-muted-foreground">{t("goingOf", { going: event.going ?? 0, capacity: event.capacity ?? 0, hasCapacity: event.capacity === null ? "no" : "yes" })}</small>}
    {ended ? <p className="text-muted-foreground">{t("eventEnded")}</p> : <PublicRsvp handle={model.handle} slug={event.slug} signedIn={model.signedIn} signInHref={`${app}/sign-in?next=${encodeURIComponent(path)}`}
      repeats={(event.dates?.filter((date) => !date.cancelled).length ?? 0) > 1} />}
    <OtherDates event={event} model={model} />
  </>;
}
/** "December 20, 2026 at 10:00 AM EST" and the place, as the sheet and the page show them. */
export const eventWhen = (event: PublicEvent, locale: string, online: string) => ({ when: eventParts(event, locale).full, where: event.online ? online : event.location });

function EventSheet({ event, locale, model }: { event: PublicEvent; locale: string; model: PublicMinistryModel }) {
  const t = useTranslations("PublicMinistry"), w = eventWhen(event, locale, t("online"));
  return <>
    <DialogHeader><DialogTitle className="text-[19px] tracking-[-.6px]">{event.title}</DialogTitle><DialogDescription className="text-muted-foreground">{w.when}<br />{w.where}</DialogDescription></DialogHeader>
    <EventBody event={event} model={model} />
  </>;
}
