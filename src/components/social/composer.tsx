"use client";
import Link from "next/link";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { DesktopComposer } from "@/components/social/desktop-composer";
import { formatWhen } from "@/lib/social/time";
import { joinParts } from "@/lib/social/join";
import { backHref, parseBack, readWork } from "@/lib/social/compose-return";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Save, ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { socialApi, SocialApiError, type Delivery, type DestinationPreview, type Target } from "@/lib/social/api";
import { autoDmApi } from "@/lib/social/auto-dm-api";
import { autoDmReady, commentRuleFor, emptyComposerAutoDm, supportsAutoDm, type ComposerAutoDm } from "@/lib/social/auto-dm-composer";
import { buildDocument, emptyComposer, mediaMode, removeFromPost, rootAttachments, showDraftFiles, stateFromDocument, uploading, usedKeys, type Attachment, type ComposerState, type DestinationState } from "@/lib/social/composer-state";
import { mediaKind } from "@/lib/social/media";
import { acceptsMime, PutError, uploadMedia } from "@/lib/social/media-upload";
import { notify } from "@/lib/toast";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedWords } from "@/lib/unsaved-words";
import { DeliveryResults } from "@/components/social/delivery-results";
import { DraftsPanel } from "@/components/social/drafts-panel";
import { SettingsLink } from "@/components/settings/settings-link";
import { ReviewDialog } from "@/components/social/review-dialog";
import { PhoneScheduleSheet } from "@/components/social/phone/phone-schedule-sheet";
import { ScheduleManager } from "@/components/social/schedule-manager";
import { SendForApprovalPanel, useApprovalRule } from "@/components/social/approval-panel";
import { SocialHeader } from "@/components/social/social-nav";
import { useReason } from "@/components/social/use-reason";
import { useAutoDmReason } from "@/components/social/auto-dm/use-auto-dm";
import { useSocialData } from "@/components/social/use-social-data";
import { PhoneComposer } from "@/components/social/phone/phone-composer";
import { useIsMobile } from "@/hooks/use-mobile";
import { platformLabels } from "@/lib/social/labels";
import { browserTimeZone } from "@/lib/social/time";
import { goUp } from "@/lib/go-up";

const emoji = ["🙏", "✝️", "❤️", "🙌", "😊", "🎉", "📖", "🕊️", "🌟", "🔥", "👏", "💛", "☀️", "🌿", "🎶", "📣", "📅", "📍", "✨", "😇", "🤝", "💬", "🙂", "😍"];

export function Composer({ tenantId, userId, initialDraftId, ministryName = null, initialText = "" }: { tenantId: string; userId: string; initialDraftId: string | null; ministryName?: string | null; initialText?: string }) {
  const locale = useLocale(), leave = useTranslations("ComponentsStickySaveBar"), t = useTranslations("SocialPublish.composer"), reason = useReason(), autoReason = useAutoDmReason(), router = useRouter(), params = useSearchParams();
  const data = useSocialData(tenantId), api = useMemo(() => socialApi(tenantId), [tenantId]), phone = useIsMobile();
  const [state, setState] = useState<ComposerState>(() => { // opened for an Auto-DM rule: its account is already picked
    const from = parseBack(params.get("back")), account = from?.kind === "rule" && !initialDraftId ? readWork<{ connectionId?: string }>(tenantId, userId, from)?.connectionId : null;
    return { ...emptyComposer(), content: initialText, ...(account ? { connectionIds: [account] } : {}) };
  }), [draft, setDraft] = useState<{ id: string; version: number } | null>(null);
  const [previews, setPreviews] = useState<DestinationPreview[]>([]), [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "schedule" | "publish">("");
  const [error, setError] = useState(""), [notice, setNotice] = useState<{ kind: "saved" | "scheduled"; id?: string } | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false), [manageOpen, setManageOpen] = useState(false), [draftsOpen, setDraftsOpen] = useState(false);
  const [manageNew, setManageNew] = useState(false), [savedText, setSavedText] = useState("");
  const [saveFailed, setSaveFailed] = useState(false), [tried, setTried] = useState(false), [askLeave, setAskLeave] = useState(false);
  // Counts the posts opened in this screen: the editor starts fresh for each, so Undo never brings another post's words back.
  const [opened, setOpened] = useState(0);
  // The stored draft as it is now, not as of the last render: two saves in a row must not make two drafts.
  const draftRef = useRef<{ id: string; version: number } | null>(null), saving = useRef<Promise<unknown>>(Promise.resolve());
  const newSchedule = () => { setManageNew(true); setManageOpen(true); };
  const [review, setReview] = useState<{ token: string; expiresAt: string; destinations: DestinationPreview[]; version: number } | null>(null);
  const [result, setResult] = useState<{ id: string; version: number; deliveries: Delivery[] } | null>(null), [retrying, setRetrying] = useState<string | null>(null);
  const [schedule, setSchedule] = useState(params.get("schedule") ?? ""), [autoDm, setAutoDm] = useState<ComposerAutoDm>(emptyComposerAutoDm);
  // Opened to fill a gap (an Auto-DM rule or a boost with no post): say so, start on the rule's account, and go back once the post is in.
  const back = parseBack(params.get("back"));
  const backAccount = () => back?.kind === "rule" ? readWork<{ connectionId?: string }>(tenantId, userId, back)?.connectionId ?? null : null;
  // "Write for this day" in the planner: the day is already chosen when the time is asked for.
  const on = params.get("on"), onDay = on && /^\d{4}-\d{2}-\d{2}$/.test(on) && !Number.isNaN(Date.parse(`${on}T09:00`)) ? on : null;
  // The computer's When row: a chosen time, or (null) the next free slot of the chosen schedule.
  const [whenTarget, setWhenTarget] = useState<Target | null>(() => onDay ? { kind: "time", scheduledFor: new Date(`${onDay}T09:00`).toISOString(), timezone: browserTimeZone() } : null);
  const autoDmRef = useRef(autoDm);
  useEffect(() => { autoDmRef.current = autoDm; });
  const controllers = useRef(new Map<string, AbortController>());
  const urls = useRef(new Set<string>());
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; });

  // Which stored draft is on screen: until it is, nothing can be typed that loading it would replace.
  const [shownDraft, setShownDraft] = useState<string | null>(null);
  // Load a stored draft once its connections are known.
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDraftId || data.state !== "ready" || loaded.current === initialDraftId) return;
    loaded.current = initialDraftId;
    void api.draft(initialDraftId).then(({ draft: stored }) => {
      if (stored.status !== "draft") { setError(t("notEditable")); setShownDraft(initialDraftId); return; }
      const restored = stateFromDocument(stored.document, data.connections);
      setState(restored); setAutoDm({ ...emptyComposerAutoDm(), ...stored.document.kept?.autoDm });
      setWhenTarget(stored.document.kept?.when ? { kind: "time", ...stored.document.kept.when } : null); setDraft({ id: stored.id, version: stored.version }); draftRef.current = { id: stored.id, version: stored.version };
      setSavedText(JSON.stringify(buildDocument(restored, data.connections, stored.document.kept?.autoDm, stored.document.kept?.when && { scheduledFor: stored.document.kept.when.scheduledFor, timezone: stored.document.kept.when.timezone }))); setSaveFailed(false); setOpened((value) => value + 1); setDraftsOpen(false); setShownDraft(initialDraftId);
      // The pictures come after the draft: until then, and when a file is gone, its card shows an icon.
      if (restored.attachments.length) void api.draftFiles(initialDraftId).then(({ files }) => setState((current) => showDraftFiles(current, files))).catch(() => undefined);
    }).catch(() => { setError(t("draftMissing")); setShownDraft(initialDraftId); });
  }, [api, data.connections, data.state, initialDraftId, t]);

  const selected = data.connections.filter((connection) => state.connectionIds.includes(connection.id));
  // A picked time is kept with the draft. It never schedules by itself.
  const pickedTime = whenTarget?.kind === "time" ? { scheduledFor: whenTarget.scheduledFor, timezone: whenTarget.timezone } : undefined;
  const pickedRef = useRef(pickedTime);
  useEffect(() => { pickedRef.current = pickedTime; });
  const [now] = useState(() => Date.now());
  const pick = (target: { scheduledFor: string; timezone: string } | null) => setWhenTarget(target && { kind: "time", ...target });
  const passed = !!pickedTime && Date.parse(pickedTime.scheduledFor) <= now;
  const document = useMemo(() => buildDocument(state, data.connections, autoDm), [state, data.connections, autoDm]);
  const documentKey = JSON.stringify(document);
  useEffect(() => {
    if (data.state !== "ready" || document.connectionIds.length === 0) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marks the check as running while the debounced call is pending
    setPreviewing(true);
    const timer = setTimeout(() => {
      void api.preview(document, controller.signal).then((response) => setPreviews(response.destinations)).catch((cause: unknown) => { if (!controller.signal.aborted && !(cause instanceof DOMException)) setPreviews([]); })
        .finally(() => { if (!controller.signal.aborted) setPreviewing(false); });
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
    // The document is compared by value so typing does not restart the call twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, data.state, documentKey]);
  useEffect(() => () => { for (const controller of controllers.current.values()) controller.abort(); for (const url of urls.current) URL.revokeObjectURL(url); }, []);

  const patchAttachment = useCallback((key: string, patch: Partial<Attachment>) => setState((current) => ({ ...current, attachments: current.attachments.map((item) => item.key === key ? { ...item, ...patch } : item) })), []);
  const describe = useCallback((cause: unknown) => {
    if (cause instanceof SocialApiError) {
      if (cause.unavailable) return t("unavailable");
      if (cause.code === "APPROVAL_REQUIRED") return reason(cause.code);
      if (cause.conflict && cause.code !== "REVIEW_REQUIRED") return t("changed");
      const destinations = cause.details.destinations as { errors: string[] }[] | undefined;
      return reason(destinations?.[0]?.errors[0] ?? cause.code ?? "UNKNOWN");
    }
    return t("failed");
  }, [reason, t]);

  /** `inPart`: the files are for another post than the shared first one; the caller puts the returned keys on it. */
  function addFiles(files: File[], inPart = false) {
    const keys: string[] = [];
    for (const file of files) {
      const key = crypto.randomUUID(), previewUrl = URL.createObjectURL(file), kind = mediaKind(file.type);
      urls.current.add(previewUrl);
      const base: Attachment = { key, fileId: null, name: file.name, mime: file.type, size: file.size, kind, previewUrl, altText: "", phase: "hashing", progress: 0, error: null };
      keys.push(key);
      const added = (current: ComposerState, item: Attachment) => ({ ...current, attachments: [...current.attachments, item], media: inPart ? current.media : [...current.media, key] });
      if (!acceptsMime(file.type)) { setState((current) => added(current, { ...base, phase: "failed", error: t("typeNotAllowed") })); continue; }
      const controller = new AbortController(); controllers.current.set(key, controller);
      setState((current) => added(current, base));
      void uploadMedia(tenantId, file, { signal: controller.signal, phase: (phase) => patchAttachment(key, { phase }), progress: (progress) => patchAttachment(key, { progress }) })
        .then((stored) => patchAttachment(key, { fileId: stored.id, phase: stored.status === "ready" ? "ready" : "quarantined", progress: 100,
          ...(stored.mediaMetadata ?? {}), error: null }))
        .catch((cause: unknown) => {
          if (controller.signal.aborted) return;
          patchAttachment(key, { phase: "failed", error: cause instanceof PutError ? t(cause.code === "CONNECTION" ? "uploadConnection" : "uploadFailed") : describe(cause) });
        }).finally(() => controllers.current.delete(key));
    }
    return keys;
  }
  /** Off the shared first post. An upload nothing shows any more is stopped; a stored file stays, so Undo can bring it back. */
  const removeAttachment = (key: string) => {
    const item = state.attachments.find((entry) => entry.key === key), next = removeFromPost(state, key);
    const stop = !!item && item.phase !== "ready" && !usedKeys(next).has(key);
    if (stop) { controllers.current.get(key)?.abort(); controllers.current.delete(key); }
    setState((current) => { const after = removeFromPost(current, key); return stop ? { ...after, attachments: after.attachments.filter((entry) => entry.key !== key) } : after; });
  };
  const moveAttachment = (from: number, to: number) => setState((current) => {
    const media = [...current.media], [moved] = media.splice(from, 1); media.splice(to, 0, moved);
    return { ...current, media };
  });
  const setDestination = (platform: keyof ComposerState["destinations"], next: DestinationState) => setState((current) => ({ ...current, destinations: { ...current.destinations, [platform]: next } }));
  const toggle = (id: string) => setState((current) => ({ ...current, connectionIds: current.connectionIds.includes(id) ? current.connectionIds.filter((entry) => entry !== id) : [...current.connectionIds, id] }));

  const postFor = (deliveries: readonly Delivery[]) => (deliveries.find((delivery) => delivery.connectionId === backAccount()) ?? deliveries[0])?.id ?? null;

  // While the text is checked again, what the last check said about its length is not repeated: the count on screen is already current.
  const shownPreviews = document.connectionIds.length === 0 ? [] : previewing ? previews.map((preview) => ({ ...preview, errors: preview.errors.filter((code) => code !== "CHARACTER_LIMIT_EXCEEDED" && code !== "TEXT_BYTE_LIMIT_EXCEEDED") })) : previews;
  const issues = shownPreviews.flatMap((preview) => preview.errors.map((code) => ({ id: preview.account.id, platform: preview.account.platform, code })));
  const autoDmBlocked = !autoDmReady(autoDm) && selected.some((connection) => supportsAutoDm(connection.platform));
  const blocked = uploading(state) || selected.length === 0 || (!state.content.trim() && rootAttachments(state).length === 0) || previewing || issues.length > 0 || autoDmBlocked;
  const [slowCheck, setSlowCheck] = useState(false);
  useEffect(() => {
    if (!previewing) return;
    const timer = setTimeout(() => setSlowCheck(true), 1000);
    return () => { clearTimeout(timer); setSlowCheck(false); };
  }, [previewing]);
  const blockedText = uploading(state) ? t("blockedUploading") : selected.length === 0 ? (tried ? t("blockedNoAccount") : "") : !state.content.trim() && rootAttachments(state).length === 0 ? t("blockedEmpty") : previewing ? (slowCheck ? t("blockedChecking") : "")
    : issues.length ? t("blockedIssues", { count: issues.length }) : autoDmBlocked ? t("blockedAutoDm") : "";

  const writtenNow = JSON.stringify(buildDocument(state, data.connections, autoDm, pickedTime));
  // Judged by what is on the screen, never by what happened before (a published result may still be showing): choosing accounts alone is not writing.
  const trimmed = (value: unknown) => JSON.stringify(value, (_key, entry) => typeof entry === "string" ? entry.trim() : entry); // spaces alone are not writing
  const hasWriting = usedKeys(state).size > 0 || trimmed(buildDocument({ ...state, connectionIds: [] }, data.connections, autoDm)) !== trimmed(buildDocument(emptyComposer(state.type), []));
  const unsaved = draft ? writtenNow !== savedText : hasWriting;
  useUnsavedWords(unsaved);
  async function store() {
    const body = buildDocument(stateRef.current, data.connections, autoDmRef.current, pickedRef.current), held = draftRef.current;
    try {
      const answer = held ? await api.change(held.id, { action: "save", version: held.version, document: body }) : await api.saveDraft(body);
      const next = { id: answer.draft.id, version: answer.draft.version };
      // Only now is it saved.
      draftRef.current = next; setDraft(next); setSavedText(JSON.stringify(body)); setSaveFailed(false);
      return next;
    } catch (cause) { setSaveFailed(true); throw cause; }
  }
  function persist() {
    const next = saving.current.catch(() => undefined).then(store);
    saving.current = next;
    return next;
  }
  async function run(kind: "save" | "schedule" | "publish", work: () => Promise<void>) {
    setBusy(kind); setError(""); setNotice(null);
    try { await work(); } catch (cause) { setError(describe(cause)); throw cause; } finally { setBusy(""); }
  }
  const saveDraft = () => void run("save", async () => { await persist(); setNotice({ kind: "saved" }); data.reload(); }).catch(() => undefined);
  /** One post-scoped comment rule (off) per Instagram or Facebook delivery; a failure never undoes the post, and says so. */
  async function createAutoDmRules(deliveries: readonly Delivery[]) {
    // Taken and cleared at once: the next post starts without it, whatever happens to the rule.
    const wish = autoDmRef.current;
    autoDmRef.current = emptyComposerAutoDm(); setAutoDm(emptyComposerAutoDm());
    if (!wish.on || !autoDmReady(wish)) return;
    const rules = autoDmApi(tenantId);
    const targets = deliveries.filter((delivery) => delivery.connectionId && supportsAutoDm(data.connections.find((connection) => connection.id === delivery.connectionId)?.platform ?? "twitter"));
    for (const delivery of targets) {
      try { await rules.create(delivery.connectionId!, commentRuleFor(wish, delivery.id)); notify.success(t("autoDmCreated")); }
      catch (cause) { notify.error(t("autoDmFailed", { reason: autoReason(cause) })); }
    }
  }
  const reset = () => { setWhenTarget(null); setState(emptyComposer(state.type)); setDraft(null); draftRef.current = null; setSavedText(""); setSaveFailed(false); setTried(false); setOpened((value) => value + 1); setPreviews([]); data.reload(); if (initialDraftId) router.replace(`/workspaces/${tenantId}/social/compose`); };
  // A ministry that requires approval: scheduling and publishing ask for it first, unless this draft already has its yes and is unchanged.
  const { rule: approvalRule } = useApprovalRule(tenantId);
  const [asking, setAsking] = useState<{ target: Target | null } | null>(null);
  async function needsApproval() {
    if (approvalRule?.settings.mode !== "required") return false;
    const held = draftRef.current;
    if (!held || unsaved) return true;
    return !(await api.approvedDrafts()).approvals.some((approval) => approval.draftId === held.id);
  }
  /**
   * Where approval is needed: someone whose own yes counts gives it with the step they are taking (recorded as their request and their yes), and goes on.
   * Anyone else is shown who to send it to, and this returns true.
   */
  async function heldForApproval(target: Target | null) {
    if (!await needsApproval()) return false;
    if (approvalRule?.selfCounts) return false;
    await persist(); setAsking({ target });
    return true;
  }
  /** The yes names the version on screen: words someone else saved meanwhile are refused, not approved. */
  async function sayYesMyself(draft: { id: string; version: number }) {
    if (approvalRule?.settings.mode === "required" && approvalRule.selfCounts) await api.requestApproval(draft.id, { approve: true, version: draft.version });
  }
  /** Saves, schedules when a time was chosen (the post then waits), and asks the approvers. */
  async function sendForApproval(): Promise<string | null> {
    if (!asking) return null;
    try {
      const saved = await persist();
      // Scheduled before asking: a post that is waiting for its yes is held by the server until it has one.
      const scheduled = asking.target ? await api.change(saved.id, { action: "schedule", version: saved.version, target: asking.target }) : null;
      if (scheduled) void createAutoDmRules(scheduled.draft.destinations);
      await api.requestApproval(saved.id);
      setAsking(null); reset(); notify.success(t("sentForApproval"));
      return null;
    } catch (cause) { return describe(cause); }
  }
  async function doSchedule(target: Target) {
    if (await heldForApproval(target)) { setScheduleOpen(false); return; }
    await run("schedule", async () => { const saved = await persist(); await sayYesMyself(saved); const done = await api.change(saved.id, { action: "schedule", version: saved.version, target }); void createAutoDmRules(done.draft.destinations); reset(); setNotice({ kind: "scheduled", id: done.draft.id });
      notify.success(t("scheduledToast")); if (back) router.replace(backHref(tenantId, back, postFor(done.draft.destinations))); });
  }
  const startPublish = () => void run("publish", async () => {
    if (await heldForApproval(null)) return;
    const saved = await persist(); const reviewed = await api.change(saved.id, { action: "review", version: saved.version });
    draftRef.current = { id: reviewed.draft.id, version: reviewed.draft.version }; setDraft(draftRef.current);
    setReview({ ...reviewed.review!, version: reviewed.draft.version });
  }).catch(() => undefined);
  async function confirmPublish() {
    if (!review || !draft) return;
    try {
      await sayYesMyself({ id: draft.id, version: review.version });
      const done = await api.change(draft.id, { action: "publishNow", version: review.version, reviewToken: review.token, timezone: browserTimeZone() });
      void createAutoDmRules(done.draft.destinations);
      setResult({ id: done.draft.id, version: done.draft.version, deliveries: done.draft.destinations }); setReview(null); setWhenTarget(null); setState(emptyComposer(state.type)); setDraft(null); draftRef.current = null; setSavedText(""); setOpened((value) => value + 1); setPreviews([]); data.reload();
    } catch (cause) { throw new Error(describe(cause)); }
  }
  // Results of a publish arrive from the worker: keep the list fresh while anything is still going out.
  useEffect(() => {
    if (!result || !result.deliveries.some((delivery) => delivery.status === "scheduled" || delivery.status === "publishing")) return;
    const timer = setInterval(() => void api.draft(result.id).then(({ draft: fresh }) => setResult({ id: fresh.id, version: fresh.version, deliveries: fresh.destinations })).catch(() => undefined), 4000);
    return () => clearInterval(timer);
  }, [api, result]);
  async function retry(delivery: Delivery) {
    if (!result) return; setRetrying(delivery.id);
    try { const next = await api.change(result.id, { action: "retry", version: result.version, deliveries: [{ id: delivery.id, version: delivery.version }] });
      setResult({ id: next.draft.id, version: next.draft.version, deliveries: next.draft.destinations }); } catch (cause) { setError(describe(cause)); } finally { setRetrying(null); }
  }
  async function duplicateDraft(summary: { id: string; version: number }) {
    // The post being written is kept first: opening the copy replaces what is on the screen.
    if (unsaved) {
      if (uploading(stateRef.current)) { setDraftsOpen(false); setError(t("blockedUploading")); return; }
      try { await persist(); } catch (cause) { notify.error(describe(cause)); return; }
      notify.success(t("savedNotice"));
    }
    try { const copy = await api.change(summary.id, { action: "duplicate", version: summary.version }); setDraftsOpen(false); router.push(`/workspaces/${tenantId}/social/compose?draft=${copy.draft.id}`); data.reload(); }
    catch (cause) { notify.error(describe(cause)); }
  }

  // Leaving (a link, Back, closing the tab) never drops what was written: it is kept as a draft and said so; only if that fails is the person asked.
  const guard = useUnsavedChangesGuard(unsaved);
  const { destination: leavingTo, setDestination: setLeavingTo } = guard;
  // The guard holds back in-app addresses only, so the path of the one it held is enough.
  // The composer is not kept under the destination, so the phone's Back cannot return to the post just left (src/lib/go-up.ts).
  const goTo = useCallback((href: string) => { const url = new URL(href, window.location.href); goUp(router, url.pathname + url.search + url.hash, { saved: true, exact: true }); }, [router]);
  const keep = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => { keep.current = async () => {
    if (uploading(stateRef.current)) { setError(t("blockedUploading")); setAskLeave(true); return; }
    try { await persist(); } catch (cause) { setError(describe(cause)); setAskLeave(true); return; }
    notify.success(t("savedNotice"));
    if (leavingTo) { guard.release(); goTo(leavingTo); }
    setLeavingTo(null);
  }; });
  useEffect(() => { if (leavingTo) void keep.current(); }, [leavingTo]);
  const tz = browserTimeZone();
  const loadingDraft = !!initialDraftId && shownDraft !== initialDraftId && data.state === "ready" && data.connections.length > 0;
  if (data.state === "loading" || loadingDraft) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-64 w-full" /></div>;
  const frame = (body: React.ReactNode) => <div className="min-w-0 space-y-4"><SocialHeader tenantId={tenantId} active="compose" zone={tz} />{body}</div>;
  if (data.state === "unavailable") return frame(<EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("unavailable")} solid />);
  if (data.state === "error") return frame(<Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={data.reload}>{t("retry")}</Button></AlertDescription></Alert>);
  // A draft made here (from an event, say) is read, changed and saved before any account is connected.
  if (data.connections.length === 0 && initialDraftId) return frame(<div className="grid max-w-2xl gap-3" data-draft-only="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {notice && <p role="status" className="text-sm">{t("savedNotice")}</p>}
    <Textarea aria-label={t("post")} rows={12} className="field-sizing-content text-base" value={state.content} disabled={!draft} onChange={(event) => setState((current) => ({ ...current, content: event.target.value }))} />
    <div className="flex flex-wrap gap-2 max-sm:flex-col">
      <Button type="button" variant="outline" className="min-h-11" disabled={!draft || busy !== ""} onClick={saveDraft}><Save aria-hidden="true" />{t("saveDraft")}</Button>
      <Button asChild className="min-h-11"><SettingsLink section="connections" href={`/workspaces/${tenantId}/social/accounts`}>{t("connectAccount")}</SettingsLink></Button>
    </div>
  </div>);
  if (data.connections.length === 0) return frame(<EmptyState illustration="emptyConnect" icon={ShieldAlert} title={t("noAccounts")} solid action={<Button asChild size="responsive"><SettingsLink section="connections" href={`/workspaces/${tenantId}/social/accounts`}>{t("goToAccounts")}</SettingsLink></Button>} />);

  const typeSupported = (type: ComposerState["type"]) => data.connections.some((connection) => connection.availability === "available" && connection.capabilities.postTypes[type] !== "unavailable");
  const off = blocked || busy !== "";
  const mode = mediaMode(rootAttachments(state).filter((item) => item.phase === "ready"));
  // Shared by both layouts: the review step, the schedule manager and the drafts list.
  const overlays = <>
    <ConfirmDialog tone="neutral" open={askLeave && leavingTo !== null} onOpenChange={(open) => { if (!open) { setAskLeave(false); setLeavingTo(null); } }}
      title={leave("leaveTitle")} description={leave("leaveBody")} cancelLabel={leave("stay")} confirmLabel={leave("leave")} onConfirm={guard.leave} />
    {asking && <SendForApprovalPanel approvers={approvalRule?.approvers ?? []} onClose={() => setAsking(null)} onSend={sendForApproval} />}
    <ReviewDialog open={review !== null} onOpenChange={(next) => { if (!next) setReview(null); }} destinations={review?.destinations ?? []} expiresAt={review?.expiresAt} onConfirm={confirmPublish} />
    <ScheduleManager key={manageNew ? "new" : "list"} tenantId={tenantId} open={manageOpen} onOpenChange={(open) => { setManageOpen(open); if (!open) setManageNew(false); }} schedules={data.schedules} onChanged={data.reload} startNew={manageNew} closeOnSave={manageNew} onCreated={setSchedule} />
    <Sheet open={draftsOpen} onOpenChange={setDraftsOpen}><SheetContent className="w-full overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
      <SheetHeader><SheetTitle>{t("draftsTitle")}</SheetTitle></SheetHeader>
      <div className="p-4 pt-0"><DraftsPanel tenantId={tenantId} drafts={data.drafts} connections={data.connections} onDuplicate={(item) => void duplicateDraft(item)} /></div>
    </SheetContent></Sheet>
  </>;
  // Going back never drops a half-written post: it is kept as a draft first, and if that fails the person stays here.
  async function goBack() {
    if (!back) return;
    if (uploading(stateRef.current)) { setError(t("blockedUploading")); return; }
    if (unsaved) {
      try { await run("save", async () => { await persist(); }); } catch { return; }
      notify.success(t("savedNotice"));
    }
    guard.release();
    router.replace(backHref(tenantId, back, result ? postFor(result.deliveries) : null));
  }
  const backView = back && <Alert role="status" data-testid="composer-back" className="mb-3 lg:mb-0"><AlertDescription className="flex flex-wrap items-center justify-between gap-2">{t(`back.${back.kind}`)}
    <Button type="button" variant="outline" size="responsive" aria-disabled={busy !== "" || undefined} onClick={() => { if (!busy) void goBack(); }}>{t(`back.${back.kind}Link`)}</Button></AlertDescription></Alert>;
  const savedView = notice && <Alert role="status" data-testid="composer-notice" className="mb-3 lg:mb-0"><AlertDescription>{notice.kind === "saved" ? t("savedNotice") : <>{t("scheduledNotice")} <Link href={`/workspaces/${tenantId}/social/planner?view=queue`} prefetch={false} className="underline">{t("viewQueue")}</Link></>}</AlertDescription></Alert>;
  const noticeView = (backView || savedView) ? <>{backView}{savedView}</> : null;
  const resultsView = result && <section className="mb-3 space-y-2 rounded-xl border bg-card p-4 lg:mb-0"><h2 className="text-sm font-semibold">{t("results")}</h2><DeliveryResults deliveries={result.deliveries} connections={data.connections} retrying={retrying} onRetry={(delivery) => void retry(delivery)} /></section>;
  const reasonFor = (connection: (typeof data.connections)[number]) => connection.availability === "unavailable" ? t("accountNeedsAttention") : connection.capabilities.postTypes[state.type] === "unavailable" ? t("typeUnsupported", { platform: platformLabels[connection.platform] }) : undefined;
  // Below 1024px the composer is the full-screen phone layout (Harvest Mobile M7); same state, checks and server calls.
  if (phone) return <>
    <PhoneComposer key={opened} onPick={pick} picked={pickedTime ? { ...pickedTime, label: joinParts([formatWhen(pickedTime.scheduledFor, pickedTime.timezone, locale), passed ? t("timePassed") : ""], ". "), passed } : null} tenantId={tenantId} ministryName={ministryName} editing={draft !== null} saved={draft !== null && savedText === writtenNow} saveFailed={saveFailed} onTried={() => setTried(true)} emoji={emoji} connections={data.connections} schedules={data.schedules} draftCount={data.drafts.length}
      state={state} setState={setState} selected={selected} mode={mode} previews={shownPreviews} autoDm={autoDm} onAutoDm={setAutoDm}
      blockedText={blockedText} off={off} busy={busy !== ""} error={error} notice={noticeView} results={resultsView}
      schedule={schedule} onSchedule={setSchedule} onManage={() => setManageOpen(true)} onDrafts={() => setDraftsOpen(true)} onNewSchedule={newSchedule} onDay={onDay}
      onFiles={addFiles} onMove={moveAttachment} onRemove={removeAttachment} onAlt={(key, altText) => patchAttachment(key, { altText })}
      onToggle={toggle} onSaveDraft={saveDraft} onPublishNow={startPublish} onConfirmSchedule={doSchedule} typeSupported={typeSupported} reasonFor={reasonFor} onDestination={setDestination} />
    {overlays}
  </>;
  const when = whenTarget?.kind === "time" ? joinParts([formatWhen(whenTarget.scheduledFor, whenTarget.timezone, locale), passed ? t("timePassed") : ""], ". ")
      : whenTarget || data.schedules.length ? joinParts([t("nextSlot"), data.schedules.find((item) => item.id === schedule)?.name ?? ""], ", ") : t("chooseATime");
  // Schedule does what the When row says; with nothing to go by yet it asks first.
  const scheduleNow = () => {
    // A time that has gone by is asked for again.
    if (passed) setScheduleOpen(true);
    else if (whenTarget) void doSchedule(whenTarget).catch(() => undefined);
    else if (data.schedules.length) void doSchedule({ kind: "next", ...(schedule ? { scheduleId: schedule } : {}) }).catch(() => undefined);
    else setScheduleOpen(true);
  };
  return <>
    <DesktopComposer key={opened} tenantId={tenantId} ministryName={ministryName} editing={draft !== null} saved={draft !== null && savedText === writtenNow} saveFailed={saveFailed} onTried={() => setTried(true)} connections={data.connections} state={state} setState={setState} selected={selected} mode={mode} previews={shownPreviews}
      autoDm={autoDm} onAutoDm={setAutoDm} blockedText={blockedText} off={off} busy={busy !== ""} error={error} notice={noticeView} results={resultsView} emoji={emoji} when={when}
      onWhen={() => setScheduleOpen(true)} onSchedule={scheduleNow} onSaveDraft={saveDraft} onPublishNow={startPublish} onDrafts={() => setDraftsOpen(true)} draftCount={data.drafts.length}
      onManage={() => setManageOpen(true)} onToggle={toggle} reasonFor={reasonFor} typeSupported={typeSupported} onDestination={setDestination}
      onFiles={addFiles} onMove={moveAttachment} onRemove={removeAttachment} onAlt={(key, altText) => patchAttachment(key, { altText })} />
    <PhoneScheduleSheet key={String(scheduleOpen)} open={scheduleOpen} onOpenChange={setScheduleOpen} schedules={data.schedules} scheduleId={schedule} onScheduleId={setSchedule}
      onManage={() => setManageOpen(true)} onNew={newSchedule} onDay={onDay} picked={pickedTime && !passed ? pickedTime : null} onPick={pick}
      blocked={off} onConfirm={doSchedule} onSaveDraft={saveDraft} onPublishNow={startPublish} />
    {overlays}
  </>;
}
