/** Harvest-owned composition of the shared builder header, phone drawer, colour tiles and installed shadcn parts (design approved 23 Dec 2026). No new kit code. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Ellipsis, Plus, Radio } from "lucide-react";
import { BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRequest } from "@/hooks/use-request";
import { createSlug } from "@/lib/community-live-view";
import type { MinistryLiveCommunity, MinistryLiveEvent } from "@/server/community-live-ministry";
import { LiveCover, liveCoverSrc } from "./live-cover";

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const rowLink = "flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";

/** Live now, coming up and earlier streams across the ministry's communities this person manages. */
export function LivestreamHome({ tenantId, communities, events, controlRoom }: { tenantId: string; communities: MinistryLiveCommunity[]; events: MinistryLiveEvent[]; /** The control room is on here. */ controlRoom: boolean }) {
  const t = useTranslations("Livestream"), common = useTranslations("ComponentsAppShell"), format = useFormatter(), router = useRouter(), request = useRequest();
  const [picking, setPicking] = useState(false), [creating, setCreating] = useState(false), [name, setName] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [menu, setMenu] = useState<MinistryLiveEvent | null>(null);
  const base = `/workspaces/${tenantId}/livestream`;
  const setUp = (slug: string) => `${base}/new?community=${slug}`;
  const edit = (event: MinistryLiveEvent) => `${base}/${event.id}?community=${event.communitySlug}`;
  const watch = (event: MinistryLiveEvent) => `/communities/${event.communitySlug}/live?event=${event.id}`;
  const cover = (event: MinistryLiveEvent) => event.cover_file_id ? liveCoverSrc(event.communitySlug, event.id, event.cover_file_id) : null;
  const live = events.filter((event) => event.state === "live");
  const coming = events.filter((event) => event.state === "draft" || event.state === "scheduled");
  const again = events.filter((event) => event.state === "ended" || event.state === "replay").toReversed();
  const when = (value: string) => format.dateTime(new Date(value), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const many = communities.length > 1;

  function start() {
    setError("");
    if (!communities.length) { setCreating(true); return; }
    if (many) { setPicking(true); return; }
    router.push(setUp(communities[0]!.slug));
  }
  /** A community made here is published at once, so its members can watch; one that cannot be published yet stays a draft and can still be set up. */
  async function create() {
    setBusy(true); setError("");
    const slug = createSlug(name);
    const made = await request<{ id: string; version: number }>(`/api/workspaces/${tenantId}/communities`, { method: "POST", body: { name: name.trim(), slug } });
    if (!made.ok) { setBusy(false); setError(made.error); return; }
    await request(`/api/workspaces/${tenantId}/communities/${made.data.id}/publish`, { method: "POST", body: { version: made.data.version, published: true } });
    router.push(setUp(slug));
  }
  async function replay(event: MinistryLiveEvent) {
    setBusy(true); setError("");
    const result = await request(`/api/communities/${event.communitySlug}/live/control-room/${event.id}`, { method: "POST", body: { kind: "event", action: "replay", version: event.version } });
    setBusy(false); setMenu(null);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }

  const add = <PhoneRoundButton label={t("new")} onClick={start} data-live-new=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  return <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 lg:p-6" data-phone-fullscreen="" data-builder-screen="" data-live-home="">
    <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={`/workspaces/${tenantId}/home`} menu={add} /></div>
    <div className="hidden items-center justify-between gap-3 lg:flex">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <Button type="button" className="min-h-11" onClick={start}><Plus aria-hidden="true" />{t("new")}</Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

    {live.map((event) => <section key={event.id} aria-label={t("liveNow")} className="flex flex-col gap-3" data-live-now="">
      <LiveCover src={cover(event)} live>
        <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(transparent,var(--background)_55%)] p-3 pt-8 text-foreground">
          <p className="truncate text-lg font-bold">{event.title}</p>
          <p className="truncate text-xs">{event.viewers === null ? event.communityName : t("watching", { community: event.communityName, count: event.viewers })}</p>
        </div>
      </LiveCover>
      <Button asChild className={builderMainButton}><Link href={controlRoom ? `/communities/${event.communitySlug}/live/control-room?event=${event.id}` : watch(event)} prefetch={false}>{t(controlRoom ? "openControlRoom" : "watch")}</Link></Button>
    </section>)}

    {coming.length > 0 && <section aria-labelledby="live-coming" className="flex flex-col gap-2">
      <h2 id="live-coming" className="px-1 text-sm font-semibold">{t("comingUp")}</h2>
      <ul className={card}>{coming.map((event) => <li key={event.id} className="flex border-b border-[var(--hv-row-line)] last:border-b-0">
        <Link href={edit(event)} prefetch={false} className={rowLink} data-live-coming="">
          <AppTile app={{ icon: CalendarDays, tone: "orange" }} className="size-9" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{event.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{[event.state === "draft" ? t("draft") : when(event.scheduled_start), many ? event.communityName : ""].filter(Boolean).join(" · ")}</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
      </li>)}</ul>
    </section>}

    {again.length > 0 && <section aria-labelledby="live-again" className="flex flex-col gap-2">
      <h2 id="live-again" className="px-1 text-sm font-semibold">{t("watchAgain")}</h2>
      <ul className={card}>{again.map((event) => <li key={event.id} className="flex items-center border-b border-[var(--hv-row-line)] last:border-b-0">
        <Link href={watch(event)} prefetch={false} className={rowLink} data-live-past="">
          <LiveCover src={cover(event)} className="w-16 shrink-0 rounded-[10px] [&_svg]:size-4" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{event.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{[format.dateTime(new Date(event.scheduled_start), { day: "numeric", month: "long" }), many ? event.communityName : ""].filter(Boolean).join(" · ")}</span>
          </span>
        </Link>
        <button type="button" aria-label={t("actionsFor", { title: event.title })} onClick={() => setMenu(event)} className="me-1 flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
      </li>)}</ul>
    </section>}

    {events.length === 0 && <div className="flex flex-col items-center gap-3 py-12 text-center" data-live-empty="">
      <Radio aria-hidden="true" className="size-10 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{t("empty")}</p>
      <Button type="button" className={builderMainButton + " max-w-xs"} onClick={start}>{t("new")}</Button>
    </div>}

    <PhoneSheet open={picking} onOpenChange={setPicking}>
      <PhoneSheetContent title={t("whichCommunity")} closeLabel={common("phoneBack")} className="overflow-y-auto">
        {communities.map((community) => <Link key={community.id} href={setUp(community.slug)} prefetch={false} className={phoneSheetOption}>{community.name}</Link>)}
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={creating} onOpenChange={setCreating}>
      <PhoneSheetContent title={t("newCommunity")} closeLabel={common("phoneBack")} className="overflow-y-auto">
        <form className={"flex flex-col gap-4 " + builderFields} onSubmit={(event) => { event.preventDefault(); if (name.trim() && !busy) void create(); }}>
          <p className="text-sm text-muted-foreground">{t("needsCommunity")}</p>
          <Label className="flex flex-col items-stretch gap-2">{t("communityName")}<Input value={name} maxLength={80} required onChange={(event) => setName(event.target.value)} /></Label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className={builderMainButton} disabled={busy || !name.trim()}>{t("createAndSetUp")}</Button>
        </form>
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={Boolean(menu)} onOpenChange={(open) => { if (!open) setMenu(null); }}>
      {menu && <PhoneSheetContent title={menu.title} closeLabel={common("phoneBack")}>
        <Link href={watch(menu)} prefetch={false} className={phoneSheetOption}>{t("watch")}</Link>
        {menu.state === "ended" && controlRoom && <button type="button" className={phoneSheetOption} disabled={busy} onClick={() => void replay(menu)}>{t("shareReplay")}</button>}
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
