"use client";
import Link from "next/link";
import { useBackLayer } from "@/hooks/use-back-layer";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CountLine } from "@/components/social/count-line";
import { nearLimit, overBy } from "@/lib/social/counts";
import { AppTile } from "@/components/phone-nav/app-dock";
import { ThreadHelp } from "@/components/social/thread-help";
import { useEffect, useState } from "react";
import {ArrowLeft, ChevronDown, ChevronRight, Clock3, Eye, FileText, Laugh, ListPlus, MoreHorizontal, Save, Settings2, SlidersHorizontal, UserCog } from "lucide-react";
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
import { PlatformLogo } from "@/components/social/platform-logo";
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
  /** The text on screen is the stored draft. */ saved?: boolean; saveFailed: boolean; onTried: () => void; schedule: string; onSchedule: (id: string) => void; onManage: () => void; onNewSchedule: () => void; /** The day "Write for this day" asked for (yyyy-MM-dd). */ onDay?: string | null; onDrafts: () => void;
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
  const initials = author.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("");
  const count = current ? ringFor(state, current.platform) : null;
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
  const options = (platform: SocialPlatform, patch: Partial<DestinationOptions>) => { const own = destinationOf(state, platform); props.onDestination(platform, { ...own, options: { ...own.options, ...patch } }); };
  const [panelOpen, setPanelOpen] = useState<Record<string, boolean>>({});
  // Dictation (M17): the browser's own speech recognition types into the shared text.
  const dictation = useDictation({ value: state.content, onText: (content) => setState((value) => ({ ...value, content })) });

  if (view === "settings") return <div className="fixed inset-0 z-40 flex flex-col bg-background" data-testid="phone-composer">
    <PhonePostSettings tenantId={tenantId} state={state} connections={selected} mode={props.mode} autoDm={props.autoDm} onAutoDm={props.onAutoDm}
      onShared={(shared) => setState((value) => ({ ...value, shared }))} onOptions={options} onBack={() => setView("compose")} />
  </div>;

  const preview = current ? props.previews.find((item) => item.account.id === current.id) : undefined;
  const own = current ? hasOwnText(state, current.platform) : false;
  return <div className="group/composer fixed inset-0 z-40 flex flex-col bg-background" data-testid="phone-composer" data-tab={current ? current.platform : "shared"}>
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
    <div className={cn("shrink-0 px-4 pt-3", previewing && "hidden")}>
      <PhoneChips tenantId={tenantId} connections={selected} value={current ? current.id : "shared"} onValueChange={openTab} ownText={(connection) => hasOwnText(state, connection.platform)} reasonFor={props.reasonFor} />
    </div>
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3", previewing && "hidden")} data-testid="phone-body">
      {props.error && <Alert variant="destructive" role="alert" className="mb-3"><AlertDescription>{props.error}</AlertDescription></Alert>}
      {props.notice}
      {props.results}
      {!current ? <>
        <button type="button" onClick={() => setAccountsOpen(true)} aria-label={t("authorLabel", { action: t("openAccounts"), accounts: accountText })} data-testid="phone-author"
          className="-mx-1 flex min-h-12 items-center gap-3 rounded-lg px-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full border bg-muted text-sm font-medium">{initials}</span>
          <span className="min-w-0"><span className="block truncate font-semibold">{author}</span>
            <span className="flex items-center gap-1 text-sm text-muted-foreground"><span className="truncate">{accountText}</span><ChevronDown className="size-4 shrink-0" aria-hidden="true" /></span></span>
        </button>
        {/* Dictation (M17, Eden 14) at the right of the first line; hidden where the browser has no speech recognition. */}
        {parts.length > 1 ? <div className="flex flex-col gap-1 pb-3">
          <PhoneThread media={threadMedia} parts={parts} onChange={(next) => setState((value) => setThreadParts(value, null, next))} onFocusPart={setActivePart} count={partCount} focus={{ index: active, token: focusToken }}
            label={(index, total) => t("threadPart", { index: index + 1, total })} placeholder={(index) => index === 0 ? t("writePost") : t("addToThreadHint")}
            firstAside={<PhoneDictation className="shrink-0 pt-1" dictation={dictation} />} />
          {parts.length < maxThreadParts && <div className="sticky bottom-0 z-10 flex flex-col bg-background"><PhoneThreadAdd onAdd={() => addPart(null)} /></div>}
                  </div> : <div className="flex min-h-[32dvh] flex-1 items-start gap-2">
          <Textarea aria-label={composer("text")} placeholder={t("writePost")} value={state.content} onChange={(event) => { const content = event.target.value; setState((value) => ({ ...value, content })); }}
            className="min-h-[32dvh] flex-1 self-stretch resize-none border-0 bg-transparent px-0 text-[17px] shadow-none focus-visible:ring-0 dark:bg-transparent" />
          <PhoneDictation className="shrink-0 pt-1" dictation={dictation} />
        </div>}
        <div className="pb-3"><ThreadHelp state={state} platforms={chosen} onChange={(next) => setState(() => next)} onOpenNetwork={(platform) => { const target = selected.find((connection) => connection.platform === platform); if (target) openTab(target.id); }} /></div>
      </> : <>
        <div className="flex min-h-11 items-center justify-between gap-2 text-sm" data-testid="phone-sync-line">
          <span className="min-w-0 truncate text-muted-foreground">{own ? version("own", { platform: platformLabels[current.platform] }) : version("same")}</span>
          <Button type="button" variant="ghost" size="responsive" className="shrink-0" onClick={() => setState((value) => own ? resetToShared(value, current.platform) : customize(value, current.platform))}>{own ? version("useShared") : version("writeOwn")}</Button>
        </div>
        <section className="mt-1 flex flex-col gap-3" data-testid="phone-platform-card" aria-label={platformLabels[current.platform]}>
          <div className="flex items-center gap-3">
            <span className="relative flex size-11 shrink-0 items-center justify-center rounded-full border bg-muted text-sm font-medium" aria-hidden="true">{initials}
              <span className="absolute -right-0.5 -bottom-0.5 flex size-5 items-center justify-center rounded-full border bg-background"><PlatformLogo colored platform={current.platform} className="size-3" /></span></span>
            <span className="min-w-0"><span className="block truncate font-semibold">{current.displayName ?? author}</span><span className="block truncate text-sm text-muted-foreground">{platformLabels[current.platform]}</span></span>
          </div>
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
        {threadOn && parts.length < maxThreadParts && <div className="mt-2"><PhoneThreadAdd onAdd={() => addPart(current.platform)} /></div>}
        <div className="mt-3 pb-3">
          <DestinationCard bare connection={current} type={state.type} state={destinationOf(state, current.platform)} count={count!} attachments={rootAttachments(state)} sharedComment={state.shared.firstCommentOn ? state.shared.firstComment : ""} preview={preview}
            open={panelOpen[current.id] ?? false} onOpenChange={(value) => setPanelOpen((open) => ({ ...open, [current.id]: value }))} onChange={(next) => props.onDestination(current.platform, next)} />
        </div>
      </>}
    </div>
    {!current && !previewing && <div className="shrink-0 px-4"><PhoneMediaStrip attachments={rootAttachments(state)} onMove={props.onMove} onRemove={props.onRemove} onAlt={props.onAlt} /></div>}
    {!current && !previewing && <PhoneDictationStatus dictation={dictation} />}
    {props.blockedText && <p role="status" className="shrink-0 truncate px-4 py-1 text-sm text-muted-foreground" data-testid="blocked-reason">{props.blockedText}</p>}
    <div className="shrink-0 px-4 pb-[calc(0.25rem+env(safe-area-inset-bottom))]">
      <div className={cn("flex items-center gap-1 border-t pt-2", previewing && "hidden")} data-testid="phone-toolbar">
        {!current && <PhoneAttachMenu onFiles={(files) => { props.onFiles(files); }} />}
        {!current && <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon-responsive" aria-label={composer("emoji")}><Laugh aria-hidden="true" className="size-5" /></Button></PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-64"><div className="grid grid-cols-6 gap-1" role="group" aria-label={composer("emoji")}>{props.emoji.map((value) => <button key={value} type="button"
            onClick={() => setState((current) => ({ ...current, content: current.content + value }))} className="min-h-11 rounded-md text-xl outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50">{value}</button>)}</div></PopoverContent></Popover>}
        {!current && threadOn && <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("addToThread")} data-testid="phone-add-thread" aria-disabled={parts.length >= maxThreadParts || undefined}
          onClick={() => { if (parts.length < maxThreadParts) addPart(null); }}><ListPlus aria-hidden="true" className="size-5" /></Button>}
        <Button type="button" variant="ghost" size="icon-responsive" aria-label={settingsOn ? t("settingsOn") : t("settings")} data-testid="phone-settings" onClick={() => setView("settings")}>
          <Indicator><SlidersHorizontal aria-hidden="true" className="size-5" />{settingsOn && <IndicatorBadge dot tone="secondary" size="sm" data-testid="settings-dot" />}</Indicator>
        </Button>
        <span className={cn("ml-auto pr-1 text-sm whitespace-nowrap tabular-nums", overBy(activeCount) ? "font-medium text-destructive" : "text-muted-foreground")} data-testid="phone-counter">{counter}</span>
      </div>
      <div className="pt-2 pointer-coarse:group-has-[textarea:focus]/composer:hidden">
      <button type="button" onClick={() => setScheduleOpen(true)} data-testid="when-row" className="flex min-h-14 w-full items-center gap-3 rounded-[18px] border border-border/60 bg-card px-3 text-start shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <AppTile app={{ icon: Clock3, tone: "violet" }} className="size-8" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{composer("when")}</span><span className="block truncate text-xs text-muted-foreground">{props.onDay ?? props.schedules.find((item) => item.id === props.schedule)?.name ?? composer(props.schedules.length ? "nextSlot" : "chooseATime")}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
      </button>
      <div data-density="comfortable"><Button type="button" className="mt-2 h-12 w-full rounded-full text-[15px] font-semibold" data-testid="phone-schedule" aria-disabled={props.busy || undefined}
        onClick={() => { if (props.busy) return; if (selected.length === 0) props.onTried(); else setScheduleOpen(true); }}>{t("schedule")}</Button></div>
      </div>
    </div>
    <PhoneAccountSheet open={accountsOpen} onOpenChange={setAccountsOpen} tenantId={tenantId} connections={props.connections} selected={state.connectionIds} onToggle={props.onToggle}
      type={state.type} onType={(type) => setState((value) => ({ ...value, type }))} typeSupported={props.typeSupported} reasonFor={props.reasonFor} />
    <PhoneScheduleSheet key={String(scheduleOpen)} open={scheduleOpen} onOpenChange={setScheduleOpen} schedules={props.schedules} scheduleId={props.schedule} onScheduleId={props.onSchedule}
      onManage={() => { setScheduleOpen(false); props.onManage(); }} onNew={() => { setScheduleOpen(false); props.onNewSchedule(); }} onDay={props.onDay} blocked={props.off} onConfirm={props.onConfirmSchedule} onSaveDraft={props.onSaveDraft} onPublishNow={props.onPublishNow} />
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

