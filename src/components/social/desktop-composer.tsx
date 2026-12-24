/** Harvest-owned computer layout of "New post", as the founder's approved drawing (docs/design/reference/social, 23 Dec 2026): a header with undo, redo, ••• and Schedule, the post on the left with its accounts, the When row, and the preview per network on the right. Composed from the composer's existing parts and installed primitives; no kit code. */
"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Clock3, Ellipsis, FileText, Laugh, MessageSquare, Redo2, Send, Save, Settings2, SlidersHorizontal, Undo2, UserCog } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppTile } from "@/components/phone-nav/app-dock";
import { SettingsLink } from "@/components/settings/settings-link";
import { ComposerPreview } from "@/components/social/composer-preview";
import { DestinationCard } from "@/components/social/destination-card";
import { MediaStrip } from "@/components/social/media-strip";
import { OptionRows } from "@/components/social/option-rows";
import { PhoneThread, PhoneThreadAdd, useThreadMedia } from "@/components/social/phone/phone-thread";
import { ConnectCircle, PlatformRing } from "@/components/social/platform-ring";
import { PlatformLogo } from "@/components/social/platform-logo";
import { ThreadHelp } from "@/components/social/thread-help";
import { useTextHistory } from "@/components/social/use-text-history";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ComposerAutoDm } from "@/lib/social/auto-dm-composer";
import type { ConnectionView, DestinationPreview } from "@/lib/social/api";
import { destinationOf, destinationText, ringFor, rootAttachments, sharedSupport, type ComposerState, type DestinationState } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { addThreadPart, cardAttachments, customize, ownMediaKeys, setOwnMedia, editPlatformText, hasOwnMedia, hasOwnText, resetToShared, restoreDestination, setThreadParts, threadOffered, threadPartCount, threadParts } from "@/lib/social/phone-composer";
import { maxThreadParts, supportsThread, type SocialPlatform } from "@/lib/social/platforms";

export function DesktopComposer({ tenantId, ministryName, editing, saved, saveFailed, onTried, connections, state, setState, selected, mode, previews, autoDm, onAutoDm, blockedText, off, busy, error, notice, results, emoji, when,
  onWhen, onSchedule, onSaveDraft, onPublishNow, onDrafts, draftCount, onManage, onToggle, reasonFor, typeSupported, onDestination, onFiles, onMove, onRemove, onAlt }: {
  tenantId: string; ministryName: string | null; editing: boolean; saved: boolean; saveFailed: boolean; onTried: () => void; connections: readonly ConnectionView[]; state: ComposerState; setState: (change: (current: ComposerState) => ComposerState) => void;
  selected: readonly ConnectionView[]; mode: "none" | "image" | "video"; previews: readonly DestinationPreview[]; autoDm: ComposerAutoDm; onAutoDm: (next: ComposerAutoDm) => void;
  blockedText: string; off: boolean; busy: boolean; error: string; notice: React.ReactNode; results: React.ReactNode; emoji: readonly string[];
  /** What the When row says now. */ when: string;
  onWhen: () => void; onSchedule: () => void; onSaveDraft: () => void; onPublishNow: () => void; onDrafts: () => void; draftCount: number; onManage: () => void;
  onToggle: (id: string) => void; reasonFor: (connection: ConnectionView) => string | undefined; typeSupported: (type: ComposerState["type"]) => boolean;
  onDestination: (platform: SocialPlatform, next: DestinationState) => void;
  onFiles: (files: File[], inPart?: boolean) => string[]; onMove: (from: number, to: number) => void; onRemove: (key: string) => void; onAlt: (key: string, text: string) => void;
}) {
  const t = useTranslations("SocialPublish.composer"), own = useTranslations("SocialPublish.version"), threadText = useTranslations("SocialPublish.thread");
  const [picked, setPicked] = useState("all"), [openMore, setOpenMore] = useState(false);
  const history = useTextHistory(state, setState), change = history.change;
  // The reason is in the warning color only until the next change to the post.
  const [presses, setPresses] = useState(0), [pressedFor, setPressedFor] = useState<ComposerState | null>(null), reasonLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (presses) reasonLine.current?.scrollIntoView({ block: "nearest" }); }, [presses]);
  const current = selected.find((connection) => connection.id === picked) ?? null, platform = current?.platform ?? null;
  const chosen = selected.map((connection) => connection.platform);
  const custom = platform ? hasOwnText(state, platform) : false;
  // As on the phone: a network's own version has its own pictures, and a network that follows the shared post has no picture tools of its own.
  // Its own pictures can stand without its own text (ticked off on the phone): its tab then shows and edits them, and says so.
  const pictures = platform ? hasOwnMedia(state, platform) : false, apart = custom || pictures;
  const writing = platform && apart ? platform : null, synced = platform !== null && !apart;
  const stripItems = writing ? ownMediaKeys(state, writing).flatMap((key) => state.attachments.filter((item) => item.key === key)) : synced ? [] : rootAttachments(state);
  const setOwnKeys = (network: SocialPlatform, edit: (keys: string[]) => string[]) => change((value) => setOwnMedia(value, network, edit));
  const addFiles = (files: File[]) => { if (!writing) { onFiles(files); return; } const keys = onFiles(files, true); setState((value) => setOwnMedia(value, writing, (held) => [...held, ...keys])); };
  const removeFile = (key: string) => writing ? setOwnKeys(writing, (held) => held.filter((entry) => entry !== key)) : onRemove(key);
  const moveFile = (from: number, to: number) => writing ? setOwnKeys(writing, (held) => { const next = [...held], [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; }) : onMove(from, to);
  const parts = threadParts(state, platform), threadShown = state.type === "post" && parts.length > 1 && (!platform || custom);
  const threadOn = platform ? custom && state.type === "post" && supportsThread(platform) : threadOffered(state.type, chosen);
  const [undone, setUndone] = useState<{ platform: SocialPlatform; before: DestinationState | undefined } | null>(null);
  const threadMedia = useThreadMedia({ attachments: state.attachments, previews, selected, platform, onFiles, onAlt });
  const tiktok = selected.find((connection) => connection.platform === "tiktok");
  const openNetwork = (value: SocialPlatform) => { const target = selected.find((connection) => connection.platform === value); if (target) setPicked(target.id); };
  const comment = () => { change((value) => ({ ...value, shared: { ...value.shared, firstCommentOn: true } })); setOpenMore(true); };

  return <div className="min-w-0 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3" data-testid="composer-header">
      <div className="flex min-w-0 items-center gap-3">
        <Button asChild variant="secondary" size="icon-responsive" className="rounded-full"><Link href={`/workspaces/${tenantId}/social/planner?view=calendar`} prefetch={false} aria-label={t("toPlanner")}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" /></Link></Button>
        <div className="min-w-0"><h1 className="truncate text-lg font-semibold">{editing ? t("editPost") : t("newPost")}</h1>
          <div className="flex items-center gap-1"><p className={saveFailed ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"} role="status" data-testid="save-state">{saveFailed ? t("saveFailed") : saved ? t("savedState") : ""}</p>
            {saveFailed && <Button type="button" variant="link" size="responsive" className="h-auto min-h-11 px-1 py-0 text-xs" onClick={onSaveDraft}>{t("tryAgain")}</Button>}</div></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={t("undo")} disabled={!history.canUndo} onClick={history.undo}><Undo2 aria-hidden="true" /></Button>
        <Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={t("redo")} disabled={!history.canRedo} onClick={history.redo}><Redo2 aria-hidden="true" /></Button>
        <Button type="button" variant="secondary" size="responsive" className="rounded-full" onClick={onDrafts}><FileText aria-hidden="true" />{t("draftsTitle")}<span className="tabular-nums" data-testid="draft-count">{draftCount}</span></Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={t("moreActions")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={onSaveDraft}><Save aria-hidden="true" />{t("saveDraft")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={off} onSelect={onPublishNow}><Send aria-hidden="true" />{t("publishNow")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={onManage}><Settings2 aria-hidden="true" />{t("manageSchedules")}</DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11"><SettingsLink section="connections" href={`/workspaces/${tenantId}/social/accounts`}><UserCog aria-hidden="true" />{t("accountsPage")}</SettingsLink></DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
        <Button type="button" size="responsive" className="rounded-full px-6" aria-disabled={off || undefined} onClick={() => { if (off) { onTried(); setPresses((count) => count + 1); setPressedFor(state); } else onSchedule(); }}>{t("schedule")}</Button>
      </div>
    </header>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {notice}
    {results}
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="min-w-0 space-y-3">
        <section className="min-w-0 space-y-3 rounded-[20px] border border-border/60 bg-card p-4 shadow-soft" aria-label={t("title")} data-testid="composer">
          <div className="flex flex-wrap items-center gap-2 border-b pb-3" role="group" aria-label={t("postTo")}>
            {connections.map((connection) => <PlatformRing key={connection.id} platform={connection.platform} accountName={connection.displayName ?? platformLabels[connection.platform]} count={ringFor(state, connection.platform)}
              selected={state.connectionIds.includes(connection.id)} disabledReason={reasonFor(connection)} onToggle={() => onToggle(connection.id)} />)}
            <ConnectCircle href={`/workspaces/${tenantId}/social/accounts`} label={t("connectAnother")} />
          </div>
          {platform && <div className="flex flex-wrap items-center justify-between gap-2" data-testid="version-line">
            <p className="flex items-center gap-2 text-sm font-medium"><PlatformLogo colored platform={platform} className="size-4" />{custom ? own("own", { platform: platformLabels[platform] }) : pictures ? own("ownPictures", { platform: platformLabels[platform] }) : own("same")}</p>
            <div className="flex flex-wrap gap-2">
              {!custom && <Button type="button" variant="secondary" size="responsive" className="rounded-full" onClick={() => { setUndone(null); change((value) => customize(value, platform)); }}>{own("writeOwn")}</Button>}
              {apart && <Button type="button" variant="secondary" size="responsive" className="rounded-full"
                onClick={() => { setUndone({ platform, before: state.destinations[platform] }); change((value) => resetToShared(value, platform)); }}>{custom ? own("useSharedShort") : own("useSharedPictures")}</Button>}
            </div>
          </div>}
          {undone && undone.platform === platform && !apart && <div className="flex flex-wrap items-center justify-between gap-2" data-testid="version-undo"><p className="text-sm text-muted-foreground">{own("usingShared")}</p>
            <Button type="button" variant="ghost" size="responsive" onClick={() => { const { platform: network, before } = undone; change((value) => restoreDestination(value, network, before)); setUndone(null); }}>{threadText("undo")}</Button></div>}
          <MediaStrip attachments={stripItems} add={!synced} onFiles={addFiles} onMove={moveFile} onRemove={removeFile} onCancel={removeFile} onAlt={onAlt}
            toolbar={<>
              {(!platform || custom) && <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon-responsive" aria-label={t("emoji")}><Laugh aria-hidden="true" /></Button></PopoverTrigger>
                <PopoverContent className="w-64"><div className="grid grid-cols-6 gap-1" role="group" aria-label={t("emoji")}>{emoji.map((value) => <button key={value} type="button"
                  onClick={() => change((now) => platform && custom ? editPlatformText(now, platform, destinationText(now, platform) + value) : { ...now, content: now.content + value })}
                  className="min-h-11 rounded-md text-xl outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:min-h-9">{value}</button>)}</div></PopoverContent></Popover>}
              {!current && selected.some((connection) => sharedSupport(connection, state.type, mode).firstComment) && <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("firstComment")} onClick={comment}><MessageSquare aria-hidden="true" /></Button>}
              {selected.length > 0 && <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("options")} aria-expanded={openMore} onClick={() => setOpenMore((value) => !value)}><SlidersHorizontal aria-hidden="true" /></Button>}
            </>}>
            {threadShown ? <PhoneThread media={threadMedia} parts={parts} onChange={(next) => change((value) => setThreadParts(value, platform, next))}
              label={(index, total) => threadText("part", { index: index + 1, total })} placeholder={() => t("placeholder")} count={(text) => threadPartCount(text, platform ? [platform] : chosen, state.type, "none")} />
              : platform && !custom ? <p className="min-h-32 whitespace-pre-wrap break-words py-2 text-muted-foreground" data-testid="synced-text">{destinationText(state, platform) || t("placeholder")}</p>
              : <Textarea id="post-text" aria-label={platform ? own("textFor", { platform: platformLabels[platform] }) : t("text")} placeholder={t("placeholder")}
                value={platform ? destinationText(state, platform) : state.content}
                onChange={(event) => { const text = event.target.value; change((value) => platform ? editPlatformText(value, platform, text) : { ...value, content: text }); }}
                className="min-h-32 resize-none border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0 dark:bg-transparent" />}
          </MediaStrip>
          {threadOn && parts.length < maxThreadParts && <PhoneThreadAdd onAdd={() => change((value) => addThreadPart(value, platform))} />}
          {!platform && <ThreadHelp state={state} platforms={chosen} onChange={(next) => change(() => next)} onOpenNetwork={openNetwork} />}
        </section>
        {/* Under the card: it comes and goes while writing, and above the card it pushed the accounts out from under the pointer. After a press on
            Schedule it is brought into view in the warning color, so the press never seems to do nothing. */}
        {blockedText && <p ref={reasonLine} role="status" className={pressedFor === state ? "text-sm font-medium text-warning" : "text-sm text-muted-foreground"} data-testid="blocked-reason">{blockedText}</p>}
        {current && <DestinationCard bare choosePictures={false} connection={current} type={state.type} state={destinationOf(state, current.platform)} count={ringFor(state, current.platform)} attachments={cardAttachments(state, current.platform)} sharedComment={state.shared.firstCommentOn ? state.shared.firstComment : ""}
          preview={previews.find((item) => item.account.id === current.id)} open onOpenChange={() => undefined} onChange={(next) => onDestination(current.platform, next)} />}
        {openMore && selected.length > 0 && <div className="space-y-3 rounded-[20px] border border-border/60 bg-card p-4 shadow-soft empty:hidden" data-testid="post-options">
          {(typeSupported("story") || state.type !== "post") && <ToggleGroup type="single" variant="outline" value={state.type} aria-label={t("postType")} onValueChange={(value) => { if (value) setState((now) => ({ ...now, type: value as ComposerState["type"] })); }}>
            <ToggleGroupItem value="post" className="min-h-11 px-4 lg:min-h-9">{t("types.post")}</ToggleGroupItem>
            <ToggleGroupItem value="story" disabled={!typeSupported("story")} className="min-h-11 px-4 lg:min-h-9">{t("types.story")}</ToggleGroupItem>
          </ToggleGroup>}
          <OptionRows hideFirstComment={current !== null} tenantId={tenantId} autoDm={autoDm} onAutoDm={onAutoDm} connections={selected} type={state.type} mode={mode} shared={state.shared} onShared={(shared) => change((value) => ({ ...value, shared }))}
            tiktok={tiktok ? destinationOf(state, "tiktok").options : undefined} onTiktok={(patch) => onDestination("tiktok", { ...destinationOf(state, "tiktok"), options: { ...destinationOf(state, "tiktok").options, ...patch } })} />
        </div>}
        <button type="button" onClick={onWhen} data-testid="when-row" className="flex min-h-16 w-full items-center gap-3 rounded-[20px] border border-border/60 bg-card px-4 text-start shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <AppTile app={{ icon: Clock3, tone: "violet" }} className="size-9" />
          <span className="min-w-0 flex-1"><span className="block font-medium">{t("when")}</span><span className="block truncate text-sm text-muted-foreground">{when}</span></span>
          <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
        </button>
      </div>
      <aside className="min-w-0 xl:sticky xl:top-4" aria-label={t("preview")}>
        <ComposerPreview ministryName={ministryName} state={state} connections={connections} previews={previews} picked={current ? current.id : "all"} onPick={setPicked} />
      </aside>
    </div>
  </div>;
}
