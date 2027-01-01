/** Harvest-owned composition of the shared builder header and drawers, colour tiles, the shared cover upload steps and installed shadcn parts (design approved 23 Dec 2026). No new kit code. */
"use client";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, CalendarDays, Eye, Camera, ChevronRight, Ellipsis, FileText, Gift, Globe, HeartHandshake, Link2, MessageSquare, Bell, RadioTower, Save, Trash2 } from "lucide-react";
import { BuilderChoices, BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { PreviewCard } from "@/components/builder/preview-card";
import { LiveNotesPicker, type NotesDoc } from "@/components/communities/live/live-notes-picker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { navigationBlocked, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { parseLiveVideoUrl, type liveCommentsModes, type LiveState } from "@/lib/community-live";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-input";
import { useCoverSentence } from "@/components/events/use-cover-sentence";
import { coverAccept, uploadEventCover } from "@/lib/event-cover";
import type { PhoneTone } from "@/lib/phone-apps";
import { LiveCover, liveCoverSrc } from "./live-cover";
import { useLiveTime } from "./live-time";
import { UpLink } from "@/components/shared/up-link";

export type SetupEvent = { id: string; title: string; provider_video_id: string; scheduled_start: string; scheduled_end: string | null; state: LiveState;
  comments_mode: (typeof liveCommentsModes)[number]; version: number; cover_file_id: string | null; prayers_enabled: boolean; reminder_minutes: number | null; public_page?: boolean };
type Draft = { title: string; videoUrl: string; start: string; commentsMode: (typeof liveCommentsModes)[number]; prayers: boolean; giveUrl: string; reminder: 15 | 60 | 1440 | null; coverFileId: string | null; notes: NotesDoc | null; publicPage: boolean };
type Panel = "video" | "start" | "comments" | "give" | "reminder" | "menu" | null;

const fromEvent = (event: SetupEvent | null, giveUrl: string, notes: NotesDoc | null, zone: string): Draft => event
  ? { title: event.title, videoUrl: `https://youtu.be/${event.provider_video_id}`, start: toZonedInput(event.scheduled_start, zone), commentsMode: event.comments_mode, prayers: event.prayers_enabled,
    giveUrl, reminder: event.reminder_minutes as Draft["reminder"], coverFileId: event.cover_file_id, notes, publicPage: Boolean(event.public_page) }
  : { title: "", videoUrl: "", start: "", commentsMode: "held", prayers: true, giveUrl: "", reminder: 15, coverFileId: null, notes: null, publicPage: false };

export function LivestreamSetup({ tenantId, community, event, giveUrl, notes, notesOn, prayerOn, controlRoom, publicCommunity }: {
  tenantId: string; community: { id: string; slug: string; name: string }; event: SetupEvent | null; giveUrl: string; notes: NotesDoc | null;
  /** Sermon notes and prayer requests are on in this environment; the control room is open to this person. */ notesOn: boolean; prayerOn: boolean; controlRoom: boolean; /** The community has a public page. */ publicCommunity: boolean }) {
  const t = useTranslations("Livestream"), states = useTranslations("CommunityLive.states"), common = useTranslations("ComponentsAppShell"), time = useLiveTime(), request = useRequest(), router = useRouter(), sentence = useCoverSentence();
  const [draft, setDraft] = useState<Draft>(() => fromEvent(event, giveUrl, notes, time.zone)), [saved, setSaved] = useState(event), [savedGive, setSavedGive] = useState(giveUrl);
  // Sent only when changed here: a note this person can't open, or one in the trash, must not be taken away by saving a title.
  const [savedNotes, setSavedNotes] = useState(notes?.id ?? null);
  const [panel, setPanel] = useState<Panel>(null), [picking, setPicking] = useState(false), [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false), [error, setError] = useState("");
  const [preview, setPreview] = useState<string | null>(null), file = useRef<HTMLInputElement>(null);
  const wide = useMediaQuery("(min-width: 1024px)");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const { destination, setDestination, leave } = useUnsavedChangesGuard(JSON.stringify(draft) !== baseline || uploading);
  const go = (href: string) => { if (!navigationBlocked(href)) router.push(href); };

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setError(""); setDraft((current) => ({ ...current, [key]: value })); };
  const started = saved !== null && !["draft", "scheduled"].includes(saved.state);
  const cancelled = saved?.state === "cancelled";
  const videoValid = parseLiveVideoUrl(draft.videoUrl.trim()) !== null;
  const giveValid = draft.giveUrl === "" || /^https:\/\/[^\s/?#@]+/.test(draft.giveUrl);
  const startIso = fromZonedInput(draft.start, time.zone);
  const coverSrc = preview ?? (saved && draft.coverFileId ? liveCoverSrc(community.slug, saved.id, draft.coverFileId) : null);
  const back = `/workspaces/${tenantId}/livestream`;
  const watch = saved ? `/communities/${community.slug}/live?event=${saved.id}` : null;

  async function chooseCover(picked: File | undefined) {
    if (!picked) return;
    setUploading(true); setError("");
    const result = await uploadEventCover(`/api/workspaces/${tenantId}/communities/${community.id}/picture`, picked, { onPhase: () => undefined, onProgress: () => undefined });
    setUploading(false);
    if (!result.ok || result.state !== "ready") { setError(result.ok ? t("coverChecking") : sentence(result)); return; }
    setPreview(URL.createObjectURL(picked)); set("coverFileId", result.fileId);
  }

  async function save(state: LiveState) {
    const missing = !draft.title.trim() ? t("needTitle") : !videoValid ? t("needVideo") : startIso === null ? t("needStart") : !giveValid ? t("needGive") : "";
    if (missing) { setError(missing); return; }
    setBusy(true); setError("");
    const endpoint = `/api/communities/${community.slug}/live`;
    const body = { title: draft.title.trim(), videoUrl: draft.videoUrl.trim(), scheduledStart: saved && started ? saved.scheduled_start : startIso, scheduledEnd: saved?.scheduled_end ?? null,
      state, commentsMode: draft.commentsMode, version: saved?.version ?? 0, ...(notesOn && (draft.notes?.id ?? null) !== savedNotes ? { notesDocId: draft.notes?.id ?? null } : {}),
      ...(draft.publicPage !== Boolean(saved?.public_page) ? { publicPage: draft.publicPage } : {}),
      options: { coverFileId: draft.coverFileId, prayersEnabled: draft.prayers, reminderMinutes: draft.reminder } };
    const result = await request<SetupEvent>(saved ? `${endpoint}/${saved.id}` : endpoint, { method: saved ? "PUT" : "POST", body });
    if (!result.ok) { setBusy(false); setError(result.error); return; }
    const next = result.data;
    setSaved(next);
    setSavedNotes(draft.notes?.id ?? null);
    if (draft.giveUrl !== savedGive) {
      const give = await request<{ url: string | null }>(`${endpoint}/${next.id}/donation-link`, { method: "PUT", body: { url: draft.giveUrl || null } });
      if (!give.ok) { setBusy(false); setError(give.error); return; }
      setSavedGive(draft.giveUrl);
    }
    // Members read a copy of the notes: publishing on save keeps it the version the leader last saved with.
    if (notesOn && draft.notes && state !== "cancelled") {
      const publish = await request(`${endpoint}/${next.id}/notes/manage`, { method: "POST", body: { action: "publish" } });
      if (!publish.ok) { setBusy(false); setError(publish.error); return; }
    }
    setBusy(false);
    setBaseline(JSON.stringify(draft));
    router.push(back);
    router.refresh();
  }

  /** Cancelling only cancels: the stream as it is stored, whatever is half typed here. */
  async function cancelStream() {
    if (!saved) return;
    setBusy(true); setError("");
    const result = await request<SetupEvent>(`/api/communities/${community.slug}/live/${saved.id}`, { method: "PUT", body: { title: saved.title, videoUrl: `https://youtu.be/${saved.provider_video_id}`,
      scheduledStart: saved.scheduled_start, scheduledEnd: saved.scheduled_end, state: "cancelled", commentsMode: saved.comments_mode, version: saved.version } });
    setBusy(false);
    if (!result.ok) return result.error;
    setBaseline(JSON.stringify(draft));
    router.push(back);
    router.refresh();
  }

  const state = saved?.state ?? "draft";
  const row = (id: string, icon: typeof Link2, tone: PhoneTone, label: string, summary: string, open: () => void, disabled = false) => <li className="border-b border-[var(--hv-row-line)] last:border-b-0">
    <button type="button" onClick={open} disabled={disabled} data-live-row={id} className="flex min-h-16 w-full items-center gap-3 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60">
      <AppTile app={{ icon, tone }} className="size-9" />
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{label}</span><span className="block truncate text-xs text-muted-foreground">{summary}</span></span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </button>
  </li>;
  const toggle = (id: string, icon: typeof Link2, tone: PhoneTone, label: string, on: boolean, change: (value: boolean) => void, disabled = false, reason?: string) => <li className="border-b border-[var(--hv-row-line)] last:border-b-0">
    <Label htmlFor={`live-${id}`} className="flex min-h-16 items-center gap-3 px-3 font-normal" data-live-row={id}>
      <AppTile app={{ icon, tone }} className="size-9" />
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] leading-snug font-semibold">{label}</span>
        {reason && <span className="block text-xs leading-snug text-muted-foreground">{reason}</span>}</span>
      <Switch id={`live-${id}`} checked={on} onCheckedChange={change} disabled={cancelled || disabled} />
    </Label>
  </li>;
  const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
  const reminders = [["off", t("reminder.off")], ["15", t("reminder.15")], ["60", t("reminder.60")], ["1440", t("reminder.1440")]] as const;
  const menu = <PhoneRoundButton label={t("more")} onClick={() => setPanel("menu")} data-live-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  const primary = state === "draft" ? t("schedule") : t("save");

  const chips = [...(prayerOn && draft.prayers ? [{ id: "prayer", icon: HeartHandshake, label: t("previewPrayer") }] : []), ...(draft.notes ? [{ id: "notes", icon: FileText, label: t("previewNotes") }] : []),
    ...(draft.giveUrl !== "" ? [{ id: "give", icon: Gift, label: t("previewGive") }] : [])];
  const submit = (className: string) => <Button type="button" data-round="" className={className} disabled={busy || uploading} onClick={() => void save(state === "draft" ? "scheduled" : state)} data-live-save="">{primary}</Button>;
  return <div className={cn("mx-auto flex w-full max-w-xl min-w-0 flex-col gap-4 lg:max-w-6xl lg:p-6", !cancelled && "pb-28")} data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="editor" data-live-setup={state}>
    <div className="contents lg:hidden"><BuilderHeader title={saved ? saved.title : t("newStream")} savedNote={states(state)} backHref={back} onPreview={watch ? () => go(watch) : undefined} menu={menu} /></div>
    <div className="hidden items-center gap-3 lg:flex">
      <PhoneRoundButton asChild label={t("back")}><UpLink href={back}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>
      <div className="min-w-0 flex-1"><h1 className="truncate text-2xl font-bold tracking-tight">{t("title")}</h1><p className="text-sm text-muted-foreground">{states(state)}</p></div>
      {watch && <PhoneRoundButton asChild label={t("preview")}><Link href={watch} prefetch={false}><Eye aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}
      {menu}
      {!cancelled && wide && submit("h-11 rounded-full px-6 text-[15px] font-semibold")}
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start lg:gap-8">
    <div className="flex min-w-0 flex-col gap-4">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <LiveCover src={coverSrc} seed={saved?.id ?? community.id}>
      {/* The wrapper holds the corner: phone buttons are positioned for their own tap area. */}
      <div className="absolute end-3 bottom-3"><Button type="button" variant="secondary" className="min-h-11 rounded-full" disabled={uploading || cancelled} onClick={() => file.current?.click()}><Camera aria-hidden="true" />{t(uploading ? "uploading" : "changeCover")}</Button></div>
      <input ref={file} type="file" accept={coverAccept} className="sr-only" tabIndex={-1} aria-label={t("changeCover")} onChange={(e) => { void chooseCover(e.target.files?.[0]); e.target.value = ""; }} />
    </LiveCover>
    <div className="px-1">
      <Input value={draft.title} maxLength={120} disabled={cancelled} aria-label={t("titleField")} placeholder={t("titleField")} onChange={(e) => set("title", e.target.value)}
        className="h-auto min-h-11 border-0 bg-transparent px-0 text-2xl font-bold shadow-none md:text-2xl dark:bg-transparent" />
      <p className="truncate text-sm text-muted-foreground">{community.name}</p>
    </div>
    <ul className={card}>
      {row("video", Link2, "rose", t("videoLink"), draft.videoUrl || t("add"), () => setPanel("video"), cancelled)}
      {row("start", CalendarDays, "orange", t("starts"), startIso ? time.when(startIso, { weekday: "long", day: "numeric", month: "long" }) : t("add"), () => setPanel("start"), cancelled || started)}
      {notesOn && row("notes", FileText, "blue", t("sermonNotes"), draft.notes ? draft.notes.title || t("untitled") : t("add"), () => setPicking(true), cancelled)}
    </ul>
    <section aria-labelledby="live-viewers" className="flex flex-col gap-2">
      <h2 id="live-viewers" className="px-1 text-sm font-semibold">{t("forViewers")}</h2>
      <ul className={card}>
        {row("comments", MessageSquare, "green", t("comments"), t(`commentModes.${draft.commentsMode}`), () => setPanel("comments"), cancelled)}
        {prayerOn && toggle("prayers", HeartHandshake, "violet", t("prayerRequests"), draft.prayers, (value) => set("prayers", value))}
        {toggle("give", Gift, "rose", t("giveButton"), draft.giveUrl !== "", (value) => { if (value) setPanel("give"); else set("giveUrl", ""); })}
        {/* The stored yes is shown even without a public page, so it can be taken back before the community is public again. */}
        {toggle("public", Globe, "blue", t("showPublic"), draft.publicPage, (value) => set("publicPage", value), !publicCommunity && !draft.publicPage, publicCommunity ? undefined : t("noPublicPage"))}
        {row("reminder", Bell, "gold", t("remindMembers"), t(`reminder.${draft.reminder ?? "off"}`), () => setPanel("reminder"), cancelled)}
      </ul>
    </section>

    </div>
    {/* The computer's live preview of the watching page: what a member sees, from what is typed. */}
    <aside aria-label={t("preview")} className="sticky top-4 hidden justify-self-center lg:block" data-live-preview-pane="">
      <PreviewCard className="lg:w-[344px]" cover={<LiveCover src={coverSrc} seed={saved?.id ?? community.id} className="rounded-none" />} chip={states(state)}>
        <div className="min-w-0"><p className="text-lg font-bold break-words">{draft.title || t("titleField")}</p><p className="truncate text-sm text-muted-foreground">{[community.name, startIso ? time.when(startIso) : ""].filter(Boolean).join(" · ")}</p></div>
        <div className="flex gap-2" aria-hidden="true">
          {chips.map((chip) => <span key={chip.id} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-muted text-sm font-medium"><chip.icon className="size-4" />{chip.label}</span>)}
        </div>
        <p className="mb-4 rounded-full border px-4 py-2.5 text-sm text-muted-foreground" aria-hidden="true">{draft.commentsMode === "off" ? t("previewNoComments") : t("previewComment")}</p>
      </PreviewCard>
    </aside>
    </div>

    {!cancelled && !wide && <div className="fixed inset-x-0 bottom-0 z-20 lg:hidden border-t border-[var(--hv-row-line)] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
      {submit(builderMainButton)}
    </div>}

    <PhoneSheet open={panel !== null} onOpenChange={(open) => { if (!open) setPanel(null); }}>
      {panel && <PhoneSheetContent fit title={t(`panels.${panel}`)} closeLabel={common("phoneBack")} className="overflow-y-auto" data-live-panel={panel}>
        {panel === "menu" ? <div className="flex flex-col">
          {state === "draft" && <button type="button" className={phoneSheetOption} disabled={busy} onClick={() => { setPanel(null); void save("draft"); }}><Save aria-hidden="true" />{t("saveDraft")}</button>}
          {/* Without the control room, starting and ending are here. */}
          {saved && !controlRoom && (state === "scheduled" || state === "live") && <button type="button" className={phoneSheetOption} disabled={busy} onClick={() => { setPanel(null); void save(state === "live" ? "ended" : "live"); }}><RadioTower aria-hidden="true" />{t(state === "live" ? "endStream" : "goLive")}</button>}
          {saved && controlRoom && !cancelled && <button type="button" className={phoneSheetOption} onClick={() => { setPanel(null); go(`/communities/${community.slug}/live/control-room?event=${saved.id}`); }}><RadioTower aria-hidden="true" />{t("openControlRoom")}</button>}
          {saved && (state === "draft" || state === "scheduled") && <button type="button" className={`${phoneSheetOption} text-destructive`} onClick={() => { setPanel(null); setConfirming(true); }}><Trash2 aria-hidden="true" />{t("cancelStream")}</button>}
        </div> : <form className={"flex flex-col gap-4 " + builderFields} onSubmit={(e) => { e.preventDefault(); setPanel(null); }}>
          {panel === "video" && <Label className="flex flex-col items-stretch gap-2">{t("videoLink")}<Input type="url" inputMode="url" value={draft.videoUrl} maxLength={2048} onChange={(e) => set("videoUrl", e.target.value.trim())} /></Label>}
          {panel === "video" && draft.videoUrl !== "" && !videoValid && <p role="alert" className="text-sm text-destructive">{t("needVideo")}</p>}
          {panel === "start" && <Label className="flex flex-col items-stretch gap-2">{t("starts")}<Input type="datetime-local" value={draft.start} onChange={(e) => set("start", e.target.value)} /></Label>}
          {panel === "give" && <Label className="flex flex-col items-stretch gap-2">{t("giveLink")}<Input type="url" inputMode="url" value={draft.giveUrl} maxLength={2048} onChange={(e) => set("giveUrl", e.target.value.trim())} /></Label>}
          {panel === "give" && !giveValid && <p role="alert" className="text-sm text-destructive">{t("needGive")}</p>}
          {panel === "comments" && <BuilderChoices id="live-comments-mode" label={t("comments")} value={draft.commentsMode} onChange={(value) => set("commentsMode", value)}
            options={(["held", "open", "off"] as const).map((value) => ({ value, label: t(`commentModes.${value}`) }))} />}
          {panel === "reminder" && <BuilderChoices id="live-reminder" label={t("remindMembers")} value={String(draft.reminder ?? "off") as "off"} onChange={(value: string) => set("reminder", value === "off" ? null : Number(value) as Draft["reminder"])}
            options={reminders.map(([value, label]) => ({ value: value as "off", label }))} />}
          <Button type="submit" data-round="" className={builderMainButton}>{t("done")}</Button>
        </form>}
      </PhoneSheetContent>}
    </PhoneSheet>
    <ConfirmDialog open={confirming} onOpenChange={setConfirming} tone="destructive" title={t("cancelTitle")} description={t("cancelBody")} confirmLabel={t("cancelStream")} cancelLabel={t("keep")} onConfirm={cancelStream} />
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
    {notesOn && <LiveNotesPicker tenantId={tenantId} open={picking} chosen={draft.notes?.id ?? null} onOpenChange={setPicking} allowNone onChoose={async (doc) => { set("notes", doc); }} />}
  </div>;
}
