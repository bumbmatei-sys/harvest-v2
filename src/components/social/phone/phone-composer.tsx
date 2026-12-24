"use client";
import Link from "next/link";
import { sharedSupport } from "@/lib/social/composer-state";
import { useBackLayer } from "@/hooks/use-back-layer";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CountLine } from "@/components/social/count-line";
import { nearLimit, overBy } from "@/lib/social/counts";
import { AppTile } from "@/components/phone-nav/app-dock";
import { ThreadHelp } from "@/components/social/thread-help";
import { useEffect, useState } from "react";
import {ArrowLeft, ChevronRight, Clock3, Eye, FileText, Laugh, ListPlus, MessageSquare, MoreHorizontal, Save, Settings2, UserCog } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { SettingsLink } from "@/components/settings/settings-link";
import { ComposerPreview } from "@/components/social/composer-preview";
import { DestinationCard } from "@/components/social/destination-card";
import { useReason } from "@/components/social/use-reason";
import { PhoneAccountSheet } from "@/components/social/phone/phone-account-sheet";
import { PhoneAttachMenu } from "@/components/social/phone/phone-attach-menu";
import { PhoneChips } from "@/components/social/phone/phone-chips";
import { PhoneDictation, PhoneDictationStatus } from "@/components/social/phone/phone-dictation";
import { useDictation } from "@/hooks/use-dictation";
import { PhoneMediaStrip } from "@/components/social/phone/phone-media-strip";
import { PhonePostSettings } from "@/components/social/phone/phone-post-settings";
import { PhoneScheduleSheet } from "@/components/social/phone/phone-schedule-sheet";
import { PhoneThread, PhoneThreadAdd, useThreadMedia } from "@/components/social/phone/phone-thread";
import type { ConnectionView, DestinationPreview, Schedule, Target } from "@/lib/social/api";
import type { ComposerAutoDm } from "@/lib/social/auto-dm-composer";
import { rootAttachments, destinationOf, destinationText, ringFor, type ComposerState, type DestinationOptions, type DestinationState } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { accountLine, addThreadPart, customize, editPlatformText, hasOwnText, resetToShared, setThreadParts, settingsInUse, threadOffered, threadPartCount, threadParts, titleLimit, titleRequired } from "@/lib/social/phone-composer";
import { platformCharacterCounters, type CharacterCount } from "@/lib/social/characters";
import { maxThreadParts, supportsThread, type SocialPlatform } from "@/lib/social/platforms";
import { cn } from "@/lib/utils";

export type PhoneComposerProps = {
  tenantId: string; ministryName: string | null; editing: boolean; emoji: readonly string[];
  connections: readonly ConnectionView[]; schedules: readonly Schedule[]; draftCount: number;
  state: ComposerState; setState: (update: (current: ComposerState) => ComposerState) => void; selected: readonly ConnectionView[]; mode: "none" | "image" | "video";
  previews: readonly DestinationPreview[]; autoDm: ComposerAutoDm; onAutoDm: (next: ComposerAutoDm) => void;
  blockedText: string; off: boolean; busy: boolean; error: string; notice: React.ReactNode; results: React.ReactNode;
  /** The text on screen is the stored draft. */ saved?: boolean; saveFailed: boolean; onTried: () => void; schedule: string; onSchedule: (id: string) => void; onManage: () => void; onNewSchedule: () => void; /** The day "Write for this day" asked for (yyyy-MM-dd). */ onDay?: string | null; onDrafts: () => void; /** A time kept with the draft, not yet used. */ picked: { scheduledFor: string; timezone: string; label: string; passed: boolean } | null; onPick: (target: { scheduledFor: string; timezone: string } | null) => void;
  onFiles: (files: File[], inPart?: boolean) => string[]; onMove: (from: number, to: number) => void; onRemove: (key: string) => void; onAlt: (key: string, text: string) => void;
  onToggle: (id: string) => void; onSaveDraft: () => void; onPublishNow: () => void; onConfirmSchedule: (target: Target) => Promise<void>;
  typeSupported: (type: ComposerState["type"]) => boolean; reasonFor: (connection: ConnectionView) => string | undefined;
  onDestination: (platform: SocialPlatform, next: DestinationState) => void;
};

/**
 * The composer below 1024px (Harvest Mobile M7, Eden 05 to 14): full screen, a close button, "New post" and the More menu at the right; the Shared and per-account
 * tabs; a full-height text area; a toolbar with the attachment menu, emoji, post settings, the counter and the Schedule icon; and the account, schedule and preview sheets.
 * State, checks and server calls are the desktop composer's (passed in); only the presentation differs.
 */
export function PhoneComposer(props: PhoneComposerProps) {
  const { tenantId, state, setState, selected } = props;
  const version = useTranslations("SocialPublish.version"), counts = useTranslations("SocialPublish.count"), t = useTranslations("SocialPublish.phone"), composer = useTranslations("SocialPublish.composer"), d = useTranslations("SocialPublish.destination"), reason = useReason();
  const [tab, setTab] = useState("shared"), [view, setView] = useState<"compose" | "settings">("compose");
  const [accountsOpen, setAccountsOpen] = useState(false), [scheduleOpen, setScheduleOpen] = useState(false), [previewing, setPreviewing] = useState(false), [previewOpen, setPreviewOpen] = useState(false), [moreOpen, setMoreOpen] = useState(false);
  useBackLayer({ open: view === "settings", onOpenChange: (open) => { if (!open) setView("compose"); } });
  const current = selected.find((connection) => connection.id === tab) ?? null;
  // Threads (M17): the post being edited on the open tab; the footer counter follows it.
  const [activePart, setActivePart] = useState(0), [focusToken, setFocusToken] = useState(0);
  const openTab = (next: string) => { setTab(next); setActivePart(0); setFocusToken(0); };
  const addPart = (platform: SocialPlatform | null) => { setState((value) => addThreadPart(value, platform)); setActivePart(parts.length); setFocusToken((value) => value + 1); };
  // The composer covers the shell on phones: its header leaves the reading order while the composer is open.
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("[data-shell-header]");
    if (!header) return;
    header.inert = true;
    return () => { header.inert = false; };
  }, []);

  const platforms = selected.map((connection) => platformLabels[connection.platform]), line = accountLine(platforms);
  const accountText = line.kind === "none" ? t("chooseAccounts") : line.more > 0 ? t("accountsMore", { first: line.first, second: line.second ?? "", count: line.more }) : line.second ? t("accountsTwo", { first: line.first, second: line.second }) : t("accountsOne", { first: line.first });
  const author = props.ministryName ?? selected[0]?.displayName ?? composer("accounts");
  const count = current ? ringFor(state, current.platform) : null;
  const own = current ? hasOwnText(state, current.platform) : false;
  const chosen = selected.map((connection) => connection.platform);
  const parts = threadParts(state, current ? current.platform : null), active = Math.min(activePart, parts.length - 1);
  const threadOn = current ? state.type === "post" && supportsThread(current.platform) : threadOffered(state.type, chosen);
  // Each post of a thread counts on its own: on the shared tab against the strictest chosen thread platform, on a platform tab against that platform.
  const partCount = (text: string, index: number): CharacterCount => current
    ? (index === 0 ? ringFor(state, current.platform) : platformCharacterCounters[current.platform](text, { type: state.type, media: "none" }))
    : threadPartCount(text, chosen, state.type, index === 0 ? props.mode : "none");
  const threadMedia = useThreadMedia({ attachments: state.attachments, previews: props.previews, selected, platform: current?.platform ?? null, onFiles: props.onFiles, onRemove: props.onRemove, onAlt: props.onAlt });
  const activeCount = partCount(parts[active].text, active);
  // A count only as the limit comes near, and only where the post itself does not show one (thread posts and network tabs do).
  const counter = !current && parts.length === 1 && nearLimit(activeCount) ? counts("of", { used: activeCount.used, limit: activeCount.limit! }) : "";
  const settingsOn = settingsInUse(state, props.autoDm);
  // A network's own version has its own pictures: added here they belong to it alone, and removing one here leaves the others' as they are.
  const writing = current && own ? current.platform : null;
  const ownKeys = writing ? destinationOf(state, writing).mediaKeys ?? rootAttachments(state).map((item) => item.key) : [];
  const ownItems = ownKeys.flatMap((key) => state.attachments.filter((item) => item.key === key));
  const setOwnKeys = (platform: SocialPlatform, change: (keys: string[]) => string[]) => setState((value) => { const held = destinationOf(value, platform);
    return { ...value, destinations: { ...value.destinations, [platform]: { ...held, mediaKeys: change(held.mediaKeys ?? rootAttachments(value).map((item) => item.key)) } } }; });
  const addFiles = (files: File[]) => { const keys = props.onFiles(files, !!writing); if (writing) setOwnKeys(writing, (held) => [...held, ...keys]); };
  const options = (platform: SocialPlatform, patch: Partial<DestinationOptions>) => { const own = destinationOf(state, platform); props.onDestination(platform, { ...own, options: { ...own.options, ...patch } }); };
  const [panelOpen, setPanelOpen] = useState<Record<string, boolean>>({});
  // Dictation (M17): the browser's own speech recognition types into the shared text.
  const dictation = useDictation({ value: state.content, onText: (content) => setState((value) => ({ ...value, content })) });

  if (view === "settings") return <div className="fixed inset-0 z-40 flex flex-col bg-background" data-testid="phone-composer">
    <PhonePostSettings tenantId={tenantId} state={state} connections={selected} mode={props.mode} autoDm={props.autoDm} onAutoDm={props.onAutoDm}
      onShared={(shared) => setState((value) => ({ ...value, shared }))} onOptions={options} onBack={() => setView("compose")} />
  </div>;

  const preview = current ? props.previews.find((item) => item.account.id === current.id) : undefined;
  return <div className="group/composer fixed inset-0 z-40 flex flex-col bg-background" data-testid="phone-composer" data-density="comfortable" data-tab={current ? current.platform : "shared"}>
    <header className="phone-header-curve relative z-10 mb-3 flex min-h-14 shrink-0 items-center gap-2 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-1">
      <PhoneRoundButton asChild label={t("close")}><Link href={`/workspaces/${tenantId}/social/planner`} prefetch={false}><ArrowLeft aria-hidden="true" className="size-[18px] rtl:rotate-180" /></Link></PhoneRoundButton>
      {/* "New post" and More at the far right; a wrapper margin, since the phone shell hides the h1 visually and any plain spacer just before it. */}
      {/* The list shell hides every h1 on a phone, so the title people see sits beside the one screen readers read. */}
      <h1 className="sr-only">{props.editing ? t("editPost") : t("newPost")}</h1>
      <div className="min-w-0 flex-1 text-center"><div aria-hidden="true" data-composer-title="" className="truncate text-base font-semibold">{props.editing ? t("editPost") : t("newPost")}</div>
        {props.saveFailed ? <div className="flex items-center justify-center gap-1"><p role="status" data-phone-keep="" className="text-xs font-medium text-destructive" data-testid="save-state">{composer("saveFailed")}</p>
          <Button type="button" variant="link" size="responsive" className="-my-3 h-auto min-h-11 px-1 py-0 text-xs" onClick={props.onSaveDraft}>{composer("tryAgain")}</Button></div>
          : props.saved && <p role="status" data-phone-keep="" className="text-xs text-muted-foreground" data-testid="save-state">{composer("savedState")}</p>}</div>
      <div className="flex items-center gap-2">
        <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
          <DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")}><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuItem className="min-h-11" onSelect={() => setPreviewOpen(true)}><Eye aria-hidden="true" className="opacity-60" size={16} />{t("preview")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={props.busy} onSelect={props.onSaveDraft}><Save aria-hidden="true" className="opacity-60" size={16} />{composer("saveDraft")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={props.onDrafts}><FileText aria-hidden="true" className="opacity-60" size={16} />{t("drafts", { count: props.draftCount })}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={props.onManage}><Settings2 aria-hidden="true" className="opacity-60" size={16} />{t("manageSchedules")}</DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11"><SettingsLink section="connections" href={`/workspaces/${tenantId}/social/accounts`}><UserCog aria-hidden="true" className="opacity-60" size={16} />{t("accountsPage")}</SettingsLink></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    <ToggleGroup type="single" value={previewing ? "preview" : "write"} aria-label={t("writeOrPreview")} className="mx-auto shrink-0"
      onValueChange={(value) => { if (value) setPreviewing(value === "preview"); }}>
      {(["write", "preview"] as const).map((value) => <ToggleGroupItem key={value} value={value} className="min-h-11 min-w-28 px-4">{t(value)}</ToggleGroupItem>)}
    </ToggleGroup>
    {previewing && <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3" data-testid="phone-preview"><ComposerPreview bare ministryName={props.ministryName} state={state} connections={props.connections} previews={props.previews} /></div>}
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3", previewing && "hidden")} data-testid="phone-body">
      {props.error && <Alert variant="destructive" role="alert" className="mb-3"><AlertDescription>{props.error}</AlertDescription></Alert>}
      {props.notice}
      {props.results}
      {/* One card, as drawn: the account circles, the text, the picture and the tools. */}
      <div className="flex shrink-0 flex-col gap-2 rounded-[20px] border border-border/60 bg-card p-4 shadow-soft" data-testid="phone-card">
      <div className="border-b pb-2"><PhoneChips author={author} connections={selected} value={current ? current.id : "shared"} onValueChange={openTab} ownText={(connection) => hasOwnText(state, connection.platform)} reasonFor={props.reasonFor}
        countFor={(connection) => ringFor(state, connection.platform)} onAdd={() => setAccountsOpen(true)} addLabel={t("authorLabel", { action: t("openAccounts"), accounts: accountText })} /></div>
      {!current ? <>
        {/* Dictation (M17, Eden 14) at the right of the first line; hidden where the browser has no speech recognition. */}
        {parts.length > 1 ? <div className="flex flex-col gap-1 pb-3">
          <PhoneThread media={threadMedia} parts={parts} onChange={(next) => setState((value) => setThreadParts(value, null, next))} onFocusPart={setActivePart} count={partCount} focus={{ index: active, token: focusToken }}
            label={(index, total) => t("threadPart", { index: index + 1, total })} placeholder={(index) => index === 0 ? t("writePost") : t("addToThreadHint")}
            firstAside={<PhoneDictation className="shrink-0 pt-1" dictation={dictation} />} />
          {parts.length < maxThreadParts && <PhoneThreadAdd onAdd={() => addPart(null)} />}
                  </div> : <div className="flex items-start gap-2">
          <Textarea aria-label={composer("text")} placeholder={t("writePost")} value={state.content} onChange={(event) => { const content = event.target.value; setState((value) => ({ ...value, content })); }}
            className="min-h-32 flex-1 resize-none border-0 bg-transparent px-0 text-[17px] shadow-none focus-visible:ring-0 dark:bg-transparent" />
          <PhoneDictation className="shrink-0 pt-1" dictation={dictation} />
        </div>}
        <div className="empty:hidden"><ThreadHelp state={state} platforms={chosen} onChange={(next) => setState(() => next)} onOpenNetwork={(platform) => { const target = selected.find((connection) => connection.platform === platform); if (target) openTab(target.id); }} /></div>
      </> : <>
        <div className="flex min-h-11 items-center justify-between gap-2 text-sm" data-testid="phone-sync-line">
          <span className="min-w-0 truncate whitespace-nowrap text-muted-foreground">{own ? version("own", { platform: platformLabels[current.platform] }) : version("same")}</span>
          <Button type="button" variant="secondary" size="responsive" className="shrink-0 rounded-full" onClick={() => setState((value) => own ? resetToShared(value, current.platform) : customize(value, current.platform))}>{own ? version("useSharedShort") : version("writeOwn")}</Button>
        </div>
        <section className="flex flex-col gap-3" data-testid="phone-platform-card" aria-label={platformLabels[current.platform]}>
          {(titleRequired(current.platform) || state.type === "article") && <TitleField platform={current.platform} value={destinationOf(state, current.platform).options.title} onChange={(title) => options(current.platform, { title })} />}
          {own && parts.length > 1 ? <PhoneThread media={threadMedia} parts={parts} onChange={(next) => setState((value) => setThreadParts(value, current.platform, next))} onFocusPart={setActivePart} count={partCount} focus={{ index: active, token: focusToken }}
            label={(index, total) => t("threadPost", { index: index + 1, total, platform: platformLabels[current.platform] })}
            placeholder={(index) => index === 0 ? t("writeFor", { platform: platformLabels[current.platform] }) : t("addToThreadHint")} /> : <>
            {threadOn && <p className="text-sm text-muted-foreground" data-testid="phone-thread-label">{t("threadPost", { index: 1, total: parts.length, platform: platformLabels[current.platform] })}</p>}
            <Textarea aria-label={d("textFor", { platform: platformLabels[current.platform] })} placeholder={t("writeFor", { platform: platformLabels[current.platform] })}
              value={own ? destinationText(state, current.platform) : ""} onChange={(event) => { const text = event.target.value; setState((value) => editPlatformText(value, current.platform, text)); }}
              className="min-h-16 resize-none border-0 bg-transparent px-0 text-[17px] shadow-none focus-visible:ring-0 dark:bg-transparent" />
          </>}
          {!own && state.content && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground" data-testid="phone-synced-text">{destinationText(state, current.platform)}</p>}
          {!own && parts.slice(1).map((part, index) => <div key={part.key} className="border-t pt-2" data-testid="phone-synced-part">
            <p className="text-xs text-muted-foreground">{t("threadPost", { index: index + 2, total: parts.length, platform: platformLabels[current.platform] })}</p>
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{part.text}</p></div>)}
          {preview && preview.errors.filter((code) => !code.startsWith("MEDIA_") && !code.startsWith("ALT_")).map((code) => <p key={code} role="status" className="text-xs font-medium text-destructive">{reason(code)}</p>)}
          {count && nearLimit(count) && <CountLine count={count} testId="phone-card-counter" />}
        </section>
      </>}
      {!current && <PhoneMediaStrip attachments={rootAttachments(state)} onMove={props.onMove} onRemove={props.onRemove} onAlt={props.onAlt} />}
      {writing && <PhoneMediaStrip attachments={ownItems} onAlt={props.onAlt}
        onRemove={(key) => { if (state.attachments.find((item) => item.key === key)?.inPart) props.onRemove(key); else setOwnKeys(writing, (held) => held.filter((entry) => entry !== key)); }}
        onMove={(from, to) => setOwnKeys(writing, (held) => { const next = [...held], [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; })} />}
      <div className={cn("sticky bottom-0 z-10 flex items-center gap-2 bg-card pt-1", previewing && "hidden")} data-testid="phone-toolbar">
        {(!current || writing) && <PhoneAttachMenu onFiles={addFiles} />}
        {(!current || writing) && <Popover><PopoverTrigger asChild><Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={composer("emoji")}><Laugh aria-hidden="true" className="size-5" /></Button></PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-64"><div className="grid grid-cols-6 gap-1" role="group" aria-label={composer("emoji")}>{props.emoji.map((value) => <button key={value} type="button"
            onClick={() => setState((now) => writing ? editPlatformText(now, writing, destinationText(now, writing) + value) : { ...now, content: now.content + value })} className="min-h-11 rounded-md text-xl outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50">{value}</button>)}</div></PopoverContent></Popover>}
        {!current && selected.some((connection) => sharedSupport(connection, state.type, props.mode).firstComment) && <Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={composer("firstComment")} onClick={() => setView("settings")}><MessageSquare aria-hidden="true" className="size-5" /></Button>}
        {!current && threadOn && <Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={t("addToThread")} data-testid="phone-add-thread" aria-disabled={parts.length >= maxThreadParts || undefined}
          onClick={() => { if (parts.length < maxThreadParts) addPart(null); }}><ListPlus aria-hidden="true" className="size-5" /></Button>}
        <Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={settingsOn ? t("settingsOn") : t("settings")} data-testid="phone-settings" onClick={() => setView("settings")}>
          <Indicator><MoreHorizontal aria-hidden="true" className="size-5" />{settingsOn && <IndicatorBadge dot tone="secondary" size="sm" data-testid="settings-dot" />}</Indicator>
        </Button>
        <span className={cn("ml-auto pr-1 text-sm whitespace-nowrap tabular-nums", overBy(activeCount) ? "font-medium text-destructive" : "text-muted-foreground")} data-testid="phone-counter">{counter}</span>
      </div>
      </div>
      {current && <>
        {threadOn && parts.length < maxThreadParts && <div className="mt-2"><PhoneThreadAdd onAdd={() => addPart(current.platform)} /></div>}
        <div className="mt-3 pb-3">
          <DestinationCard bare connection={current} type={state.type} state={destinationOf(state, current.platform)} count={count!} attachments={rootAttachments(state)} sharedComment={state.shared.firstCommentOn ? state.shared.firstComment : ""} preview={preview}
            open={panelOpen[current.id] ?? false} onOpenChange={(value) => setPanelOpen((open) => ({ ...open, [current.id]: value }))} onChange={(next) => props.onDestination(current.platform, next)} />
        </div>
      </>}
      <div className="py-3">
      <button type="button" onClick={() => setScheduleOpen(true)} data-testid="when-row" className="flex min-h-14 w-full items-center gap-3 rounded-[18px] border border-border/60 bg-card px-3 text-start shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <AppTile app={{ icon: Clock3, tone: "violet" }} className="size-8" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{composer("when")}</span><span className="block truncate text-xs text-muted-foreground">{props.picked?.label ?? props.onDay ?? props.schedules.find((item) => item.id === props.schedule)?.name ?? composer(props.schedules.length ? "nextSlot" : "chooseATime")}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
      </button>
      </div>
    </div>
    {!current && !previewing && <PhoneDictationStatus dictation={dictation} />}
    {props.blockedText && <p role="status" className="shrink-0 truncate px-4 py-1 text-sm text-muted-foreground" data-testid="blocked-reason">{props.blockedText}</p>}
    <div className="shrink-0 px-4 pb-[calc(0.25rem+env(safe-area-inset-bottom))]">
      <div className="pt-2 pointer-coarse:group-has-[textarea:focus]/composer:hidden">
      <div data-density="comfortable"><Button type="button" className="mt-2 h-12 w-full rounded-full text-[15px] font-semibold" data-testid="phone-schedule" aria-disabled={props.busy || undefined}
        onClick={() => { if (props.busy) return; if (selected.length === 0) props.onTried(); else setScheduleOpen(true); }}>{t("schedule")}</Button></div>
      </div>
    </div>
    <PhoneAccountSheet open={accountsOpen} onOpenChange={setAccountsOpen} tenantId={tenantId} connections={props.connections} selected={state.connectionIds} onToggle={props.onToggle}
      type={state.type} onType={(type) => setState((value) => ({ ...value, type }))} typeSupported={props.typeSupported} reasonFor={props.reasonFor} />
    <PhoneScheduleSheet key={String(scheduleOpen)} open={scheduleOpen} onOpenChange={setScheduleOpen} schedules={props.schedules} scheduleId={props.schedule} onScheduleId={props.onSchedule}
      onManage={() => { setScheduleOpen(false); props.onManage(); }} onNew={() => { setScheduleOpen(false); props.onNewSchedule(); }} onDay={props.onDay} picked={props.picked && !props.picked.passed ? props.picked : null} onPick={props.onPick} blocked={props.off} onConfirm={props.onConfirmSchedule} onSaveDraft={props.onSaveDraft} onPublishNow={props.onPublishNow} />
    <Sheet open={previewOpen} onOpenChange={setPreviewOpen}><SheetContent side="bottom" className="rounded-t-[25px]" aria-describedby={undefined}>
      <SheetHeader><SheetTitle className="text-[17px]">{t("preview")}</SheetTitle></SheetHeader>
      <div className="px-4 pb-4"><ComposerPreview state={state} connections={props.connections} previews={props.previews} /></div>
    </SheetContent></Sheet>
  </div>;
}

/** The title on a platform card that needs one (Eden 07: "Short title", Required, the counter, a red border until it is filled). */
function TitleField({ platform, value, onChange }: { platform: SocialPlatform; value: string; onChange: (value: string) => void }) {
  const t = useTranslations("SocialPublish.phone"), limit = titleLimit(platform), required = titleRequired(platform), id = `phone-title-${platform}`;
  return <div className="space-y-1.5" data-testid="phone-card-title">
    <div className="flex items-center gap-2"><label htmlFor={id} className="text-sm font-medium">{platform === "youtube" ? t("shortTitle") : t("title")}</label>
      {required && <span className="text-xs font-medium text-destructive">{t("required")}</span>}
      {limit !== null && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{t("titleCount", { used: value.length, limit })}</span>}</div>
    <Input id={id} value={value} maxLength={limit ?? undefined} aria-invalid={required && !value.trim() ? true : undefined} placeholder={platform === "youtube" ? t("titleHint", { platform: platformLabels[platform] }) : undefined}
      onChange={(event) => onChange(event.target.value)} className="min-h-11" />
    {platform === "youtube" && <p className="text-xs text-muted-foreground">{t("titleNote")}</p>}
  </div>;
}

