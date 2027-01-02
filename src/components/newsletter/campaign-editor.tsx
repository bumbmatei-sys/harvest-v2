"use client";
import { flushSync } from "react-dom";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useUnsavedWords } from "@/lib/unsaved-words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Clock, Ellipsis, Eye, LayoutTemplate, Mail, Monitor, Palette, Pencil, Plus, Redo2, Send, Smartphone, Undo2, Users } from "lucide-react";
import { ownSave, unanswered, useAutosave, useSaveThenLeave, type AutosaveResult } from "@/hooks/use-autosave";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LoadTheirVersion } from "@/components/load-their-version";
import { BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BlockSettings } from "@/components/newsletter/block-settings";
import { ImagePicker } from "@/components/newsletter/image-picker";
import { DesignPanel } from "@/components/newsletter/design-panel";
import { EmailPreview } from "@/components/newsletter/email-preview";
import { AudienceFields, SenderFields, WhenFields, useRecipientEstimate, type ListOption, type SenderOption, type When } from "@/components/newsletter/send-step";
import { newsletterMissed } from "@/lib/newsletter-late";
import { EditorRow, SendPanel, type Dispatch, type Place, type TestResult } from "@/components/newsletter/editor/send-panel";
import { COVER, EmailCanvas } from "@/components/newsletter/editor/canvas";
import { AddParts, type AddView } from "@/components/newsletter/editor/add-drawer";
import { SenderDrawer } from "@/components/newsletter/editor/sender-drawer";
import { TemplatePicker } from "@/components/newsletter/template-picker";
import { useCrmRequest } from "@/components/crm/request";
import { useProblemWords } from "@/components/newsletter/use-problem-words";
import { documentProblem } from "@/lib/email/document-problem";
import { emailDocumentSchema, isEmailDocument, moveBlock, newId, richParagraphs, withBrand, type BrandKit, type EmailBlock, type EmailDocument } from "@/lib/email/blocks";
import { blockToFix, inboxCheck } from "@/lib/email/inbox-check";
import { blankDocument, templateDocument, type TemplateId } from "@/lib/email/templates";
import { commit, redo, startHistory, undo } from "@/lib/crm-forms";
import { notify } from "@/lib/toast";
import { formatScheduled, scheduleInputValue, zonedSchedule } from "@/lib/newsletter-schedule";
import { sameJson } from "@/lib/same-json";
import { cn } from "@/lib/utils";

export type CampaignData = { id: string; name: string; state: string; version: number; subject: string; preheader: string | null; senderId: string | null; replyToId: string | null;
  content: unknown; selection: { listIds: string[]; segmentIds: string[] }; scheduledAt?: string | null; timezone?: string | null; frozenAt?: string | null };
type Draft = { name: string; subject: string; preheader: string; doc: EmailDocument; listIds: string[]; segmentIds: string[]; senderId: string | null; replyToId: string | null };
type Save = "saved" | "saving" | "error" | "conflict";
type Panel = null | "audience" | "mail" | "when" | "add" | "design" | "templates" | "send" | "reader" | "rename" | "sender" | { part: string } | { picture: string };
const AUTOSAVE_MS = 1200;
/** A new part starts empty, with grey hints on the screen: sample words would be sent. Only a row of links needs names to show at all. */
const copyKeys = ["linkOne", "linkTwo", "before", "after", "courseBadge", "courseButton", "ebookBadge", "ebookButton", "communityBadge", "communityButton", "readingsHeading", "readingsButton", "comingButton", "saveDateButton", "placeButton", "declineButton", "liveBadge", "liveButton", "serveHeading", "serveButton", "questionButton"] as const;

/** The newsletter editor, one screen (approved drawing, docs/design/reference/newsletter/): the email edited in place, its audience and subject as rows,
 *  "Add" for new parts and "Next" for sending. Phone: the shared builder's header and drawers; computer: the settings on the left, the email on the right. */
export function CampaignEditor({ origin, tenantId, ministryName, timeZone, campaign, brandKit, lists, groups, senders, suggestions, stagingSendTest = false }: {
  /** The app's public address, for a link to an article. */ origin: string; suggestions: boolean; stagingSendTest?: boolean; tenantId: string; ministryName: string; timeZone: string; campaign: CampaignData; brandKit: { kit: BrandKit; version: number }; lists: ListOption[]; groups: ListOption[]; senders: SenderOption[];
}) {
  const t = useTranslations("NewsletterCampaigns"), e = useTranslations("NewsletterCampaigns.editor"), d = useTranslations("NewsletterCampaigns.defaults"), addText = useTranslations("NewsletterCampaigns.add"), request = useCrmRequest();
  const r = useTranslations("NewsletterCampaigns.one"), c = useTranslations("NewsletterCampaigns.canvas"), types = useTranslations("NewsletterCampaigns.blocks"), app = useTranslations("ComponentsAppShell");
  const phone = useMediaQuery("(max-width: 1023.98px)"), router = useRouter(), locale = useLocale();
  const initial = useMemo<Draft>(() => {
    // A stored email can lack some or all of its brand details (an old send): the gaps take the plain defaults, never a crash.
    const stored = isEmailDocument(campaign.content) ? withBrand(campaign.content as EmailDocument) : null;
    return {
    // A new email is stored with its name ("Draft") as the subject, which the server needs: on the screen that is no subject yet.
    name: campaign.name, subject: [e("draft"), d("name")].includes(campaign.subject) ? "" : campaign.subject, preheader: campaign.preheader ?? "",
    // An email saved before the ministry set its mailing address starts with the one from Sender; autosave stores it.
    doc: stored ? (stored.brand.address.trim() || !brandKit.kit.address.trim() ? stored : { ...stored, brand: { ...stored.brand, address: brandKit.kit.address } }) : blankDocument(brandKit.kit),
    listIds: campaign.selection.listIds, segmentIds: campaign.selection.segmentIds, senderId: campaign.senderId, replyToId: campaign.replyToId,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [history, setHistory] = useState(() => startHistory(initial));
  const [dispatch, setDispatch] = useState<Dispatch>({ state: campaign.state, version: campaign.version, scheduledAt: campaign.scheduledAt ?? null, timezone: campaign.timezone ?? null, frozenAt: campaign.frozenAt ?? null });
  // Only a draft (or a reviewed draft) can change; a scheduled, cancelled or sent email is frozen.
  const locked = !["draft", "reviewed"].includes(dispatch.state);
  const [openedAt] = useState(() => Date.now());
  const missed = newsletterMissed(dispatch.state, dispatch.scheduledAt, openedAt);
  const [when, setWhen] = useState<When>(() => campaign.scheduledAt ? { mode: "later", at: scheduleInputValue(campaign.scheduledAt, campaign.timezone ?? timeZone) } : { mode: "now", at: "" });
  const [testResult, setTestResult] = useState<TestResult>(null);
  const [testSending, setTestSending] = useState(false);
  const testSendingRef = useRef(false);
  const draft = history.present;
  const fromSend = useRef(false), [addView, setAddView] = useState<AddView>("tiles");
  const [selected, setSelected] = useState<string | null>(null), [panel, setPanel] = useState<Panel>(null), [device, setDevice] = useState<"computer" | "phone">("computer");
  const wide = useMediaQuery("(min-width: 1280px)"), [rowBack, setRowBack] = useState<{ back: () => void } | null>(null);
  const [save, setSave] = useState<Save>("saved"), [announcement, setAnnouncement] = useState(""), [kitVersion, setKitVersion] = useState(brandKit.version), [kitSaving, setKitSaving] = useState(false);
  const [pendingTemplate, setPendingTemplate] = useState<TemplateId | "blank" | null>(null);
  const version = useRef(campaign.version);
  // Compared in the form it is shown in, so only opening writes nothing and never gets in a colleague's way.
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial));
  // What was filled in on screen (brand details, the mailing address) is stored with the first change, or before a test or a review reads it.
  const filledIn = useRef(!sameJson(initial.doc, campaign.content));
  const dirty = JSON.stringify(draft) !== savedJson;
  // "Load their version" has been agreed to: nothing else asks about leaving.
  const [loadingTheirs, setLoadingTheirs] = useState(false);
  useUnsavedWords(dirty && !loadingTheirs);
  const deferredDraft = useDeferredValue(draft);
  const parsed = useMemo(() => emailDocumentSchema.safeParse(draft.doc), [draft.doc]);
  const valid = parsed.success && draft.name.trim().length > 0;
  const problem = useMemo(() => parsed.success ? null : documentProblem(draft.doc), [parsed, draft.doc]), problemWords = useProblemWords();
  const checks = useMemo(() => inboxCheck({ subject: deferredDraft.subject, preheader: deferredDraft.preheader, doc: deferredDraft.doc }), [deferredDraft.subject, deferredDraft.preheader, deferredDraft.doc]);
  const { estimate } = useRecipientEstimate(tenantId, draft.listIds, draft.segmentIds);
  const copy = useCallback(() => Object.fromEntries(copyKeys.map((k) => [k, d(k)])), [d]);

  const change = useCallback((fn: (draft: Draft) => Draft, key?: string) => { setHistory((h) => commit(h, fn(h.present), Date.now(), key ?? null)); }, []);
  const changeBlocks = useCallback((fn: (blocks: EmailBlock[]) => EmailBlock[], key?: string) => change((x) => ({ ...x, doc: { ...x.doc, blocks: fn(x.doc.blocks) } }), key), [change]);
  const changeBrand = useCallback((patch: Partial<BrandKit>, key?: string) => change((x) => ({ ...x, doc: { ...x.doc, brand: { ...x.doc.brand, ...patch } } }), key ? `brand-${key}` : undefined), [change]);

  const saved = useRef(savedJson);
  /** Saves sent with no answer since the last acknowledged one. */
  const sent = useRef<string[]>([]);
  const payload = (value: Draft) => ({ name: value.name.trim(), subject: value.subject.trim() || e("draft"), preheader: value.preheader.trim() || null, senderId: value.senderId, replyToId: value.replyToId,
    selection: { listIds: value.listIds, segmentIds: value.segmentIds }, content: value.doc });
  /** The stored email is what `body` asked for, read the way the server reads it. */
  function holds(stored: CampaignData, body: string) {
    const asked = payload(JSON.parse(body) as Draft), doc = emailDocumentSchema.safeParse(asked.content);
    const sorted = (ids: string[]) => [...ids].sort();
    const words = (x: { name: string; subject: string; preheader: string | null; senderId: string | null; replyToId: string | null; selection: CampaignData["selection"] }, content: unknown) =>
      ({ name: x.name, subject: x.subject, preheader: x.preheader, senderId: x.senderId, replyToId: x.replyToId, lists: sorted(x.selection.listIds), segments: sorted(x.selection.segmentIds), content });
    return ["draft", "reviewed"].includes(stored.state) && doc.success && sameJson(words(stored, stored.content), words(asked, doc.data));
  }
  const saveRef = useRef(save);
  const validRef = useRef(valid);
  const lockedRef = useRef(locked);
  const draftRef = useRef(draft);
  useEffect(() => {
    saveRef.current = save;
    validRef.current = valid;
    lockedRef.current = locked;
    draftRef.current = draft;
  }, [save, valid, locked, draft]);

  const persist = async (value: Draft, always = false): Promise<AutosaveResult> => {
    const body = JSON.stringify(value);
    // Taken back to what is stored: nothing is left to send, and a failure to send it no longer matters.
    if (body === saved.current && !always && !sent.current.length) {
      if (saveRef.current === "error") { saveRef.current = "saved"; setSave("saved"); }
      return true;
    }
    const isValid = emailDocumentSchema.safeParse(value.doc).success && value.name.trim().length > 0;
    if (saveRef.current === "conflict" || lockedRef.current || !isValid) return false;
    saveRef.current = "saving";
    setSave("saving");
    const url = `/api/workspaces/${tenantId}/newsletter/campaigns/${campaign.id}`;
    /** What `body` holds is now stored as `stored`, whether the save said so itself or the stored record showed it. */
    function acknowledged(stored: number, text: string) {
      sent.current = []; version.current = stored; setDispatch((x) => ({ ...x, state: "draft", version: stored })); saved.current = text; filledIn.current = false; setSavedJson(text); saveRef.current = "saved"; setSave("saved");
    }
    const result = await request<{ version: number }>(url, { method: "PATCH", body: { ...payload(value), version: version.current } });
    if (result.ok) { acknowledged(result.data.version, body); return true; }
    if (unanswered(result.status)) sent.current.push(body);
    if (result.status === 409) {
      const own = await ownSave(sent.current, async () => { const read = await request<CampaignData>(url, { method: "GET" }); return read.ok ? read.data : null; }, holds);
      // Ours after all: then anything newer is sent on top of it.
      if (own) { acknowledged(own.stored.version, own.body); return body === own.body || persist(value, always); }
    }
    const nextState: Save = result.status === 409 ? "conflict" : "error";
    saveRef.current = nextState;
    setSave(nextState);
    return result.status === 0 ? "retry" : false;
  };
  const canAutosave = valid && !locked && save !== "conflict";
  const { schedule, flush, cancel, serialize } = useAutosave(() => persist(draftRef.current), AUTOSAVE_MS, canAutosave);

  useEffect(() => {
    if (!canAutosave) return;
    schedule();
    return cancel;
  }, [draft, canAutosave, schedule, cancel]);

  useEffect(() => {
    function keys(event: KeyboardEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (lockedRef.current || target?.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault(); setHistory((h) => event.shiftKey ? redo(h) : undo(h));
    }
    window.addEventListener("keydown", keys); return () => window.removeEventListener("keydown", keys);
  }, []);

  async function retrySave() {
    if (lockedRef.current || saveRef.current === "conflict" || !validRef.current) return;
    await flush();
  }
  async function storeAll() {
    if (!validRef.current || saveRef.current === "conflict") return false;
    if (!await flush()) return false;
    if (JSON.stringify(draftRef.current) !== saved.current || filledIn.current) {
      return await serialize(() => persist(draftRef.current, true)) === true;
    }
    return true;
  }
  async function sendTest() {
    if (testSendingRef.current) return;
    testSendingRef.current = true;
    setTestSending(true);
    try {
      if (!lockedRef.current) {
        if (!validRef.current) {
          notify.error(problem ? problemWords(problem) : e("fixFields"));
          return;
        }
        if (saveRef.current === "conflict") {
          notify.error(e("conflict"));
          return;
        }
        const readSave = (): Save => saveRef.current;
        const savedOk = await storeAll();
        const saveStateAfter = readSave();
        if (!savedOk || saveStateAfter === "error" || saveStateAfter === "conflict") {
          notify.error(saveStateAfter === "conflict" ? e("conflict") : e("saveFailed"));
          return;
        }
      }
      const endpoint = stagingSendTest ? "send-test" : "test-sink";
      const result = await request<{ test?: boolean; mailbox?: "ses_staging" | "synthetic"; messageId?: string }>(
        `/api/workspaces/${tenantId}/newsletter/campaigns/${campaign.id}/${endpoint}`,
        { method: "POST", body: {} },
      );
      if (result.ok) {
        const mailbox = result.data.mailbox === "ses_staging" ? "ses_staging" : "synthetic";
        setTestResult({ ok: true, at: Date.now(), mailbox });
        notify.success(mailbox === "ses_staging" ? e("testSentStaging") : e("testSent"));
      } else {
        const errorMessage = result.error || e("testFailed");
        setTestResult({ ok: false, at: Date.now(), error: errorMessage });
        notify.error(errorMessage);
      }
    } finally {
      testSendingRef.current = false;
      setTestSending(false);
    }
  }
  async function saveKit() {
    setKitSaving(true);
    const result = await request<{ version: number }>(`/api/workspaces/${tenantId}/newsletter/brand-kit`, { method: "PUT", body: { kit: draft.doc.brand, ...(kitVersion ? { version: kitVersion } : {}) } });
    setKitSaving(false);
    if (result.ok) { setKitVersion(result.data.version); notify.success(t("design.saved")); } else notify.error(t("design.saveFailed"));
  }
  function applyTemplate(id: TemplateId | "blank") {
    const doc = id === "blank" ? blankDocument(draft.doc.brand) : templateDocument(id, draft.doc.brand);
    change((x) => ({ ...x, doc }));
    setSelected(null); setPanel(null); setPendingTemplate(null);
  }

  const shown = save === "saved" && dirty ? (valid ? "saving" : "invalid") : save;
  // The part that stops saving, when it is not the one being worked on: the screen offers the way to it, and nothing moves while it is being typed in.
  const open = !problem || (problem.at === "part" ? typeof panel === "object" && panel !== null && "part" in panel && panel.part === problem.id : problem.at === "design" ? panel === "design"
    : problem.at === "cover" ? typeof panel === "object" && panel !== null && "picture" in panel && panel.picture === COVER : false);
  function fix() {
    const shownPart = problem?.at === "part" ? `[data-email-canvas] [data-block="${problem.id}"]` : problem?.at === "cover" ? "[data-email-canvas]" : null;
    if (shownPart) document.querySelector<HTMLElement>(shownPart)?.scrollIntoView({ block: problem?.at === "cover" ? "start" : "center" });
    if (problem?.at === "part") { setSelected(problem.id); setPanel({ part: problem.id }); }
    else if (problem?.at === "cover") setPanel({ picture: COVER });
    else if (problem?.at === "design") setPanel("design");
  }
  // Said in the shared toast, which stays in sight wherever the page is scrolled to and moves nothing.
  const blocked = !locked && problem && !open ? problemWords(problem) : null;
  const fixRef = useRef(fix);
  useEffect(() => { fixRef.current = fix; });
  const reachable = problem?.at === "part" || problem?.at === "cover" || problem?.at === "design";
  useEffect(() => {
    if (!blocked) return;
    notify.error(blocked, { id: "save-blocked", duration: Infinity, action: reachable ? { label: e("fix"), onClick: () => fixRef.current() } : undefined });
    return () => { notify.dismiss("save-blocked"); };
  }, [blocked, reachable, e]);
  const status = shown === "saving" ? e("saving") : shown === "saved" ? e("saved") : shown === "conflict" ? e("conflict") : shown === "invalid" ? (problem ? problemWords(problem) : e("fixFields")) : e("saveFailed");
  // The reason stays in the header after the toast is closed, and leads to the part itself.
  const leads = shown === "invalid" && !locked && !open && (problem?.at === "part" || problem?.at === "cover" || problem?.at === "design");
  /** Saves pending edits before the server review, which reads the stored revision, and says which revision that is. */
  async function beforeReview() {
    return valid && await storeAll() ? version.current : null;
  }
  const changeDispatch = (next: Partial<Dispatch>) => setDispatch((x) => { const merged = { ...x, ...next }; version.current = merged.version; return merged; });
  // Leaving with something still unsaved asks first.
  const { destination, setDestination, leave } = useUnsavedChangesGuard(shown !== "saved" && !locked && !loadingTheirs);
  const askLeave = useSaveThenLeave(destination, flush, () => JSON.stringify(draftRef.current) !== saved.current, leave);

  /** Closing a drawer: back to where it was opened from. */
  function closePanel() {
    if (panel === "add" && addView !== "tiles") return setAddView("tiles");
    setAddView("tiles");
    const back = fromSend.current && panel !== "send"; fromSend.current = false;
    setPanel(back ? "send" : null);
  }
  const patchPart = (id: string, patch: Record<string, unknown>, key?: string) => changeBlocks((list) => list.map((x) => x.id === id ? { ...x, ...patch } as EmailBlock : x), key);
  const partIndex = (id: string) => draft.doc.blocks.findIndex((block) => block.id === id);
  const name = (id: string) => { const block = draft.doc.blocks.find((x) => x.id === id); return block ? types(block.type) : ""; };
  /** A new text part is waiting for the cursor, so the closing drawer must not take it back. */
  const taking = useRef(false);
  const cleanupFocusRef = useRef<(() => void) | null>(null);
  const pendingFocusRef = useRef<{ blockId: string; hand: () => void; isHolderFocused: () => boolean } | null>(null);
  useEffect(() => () => { cleanupFocusRef.current?.(); }, []);
  const handleEditorReady = useCallback((blockId: string, editor: Editor | null) => {
    if (!editor) return;
    // The writing box reports from inside React's own work, where the screen cannot be brought up to date at once: the cursor is handed over a moment
    // later, before anything else the person does. A box thrown away in the meantime (React mounts twice while developing) leaves it to the next one.
    queueMicrotask(() => {
      const pending = pendingFocusRef.current;
      if (!pending || pending.blockId !== blockId || editor.isDestroyed) return;
      const mine = pending.isHolderFocused();
      flushSync(pending.hand);
      if (mine && !editor.isDestroyed) {
        editor.commands.setTextSelection(editor.state.doc.content.size);
        editor.view.focus();
      }
    });
  }, []);
  function addPart(block: EmailBlock, write = false) {
    cleanupFocusRef.current?.();
    // A phone opens its keyboard only for a focus made inside the tap, and the writing box is not there yet: a box nobody sees takes the cursor now
    // and hands it, with anything already typed, to the writing box as soon as it mounts.
    let holder: HTMLTextAreaElement | null = null;
    if (block.type === "text") {
      taking.current = true;
      // The drawer lets the cursor go only once it is closing.
      flushSync(() => setPanel(null));
      holder = document.createElement("textarea");
      holder.setAttribute("aria-hidden", "true"); holder.setAttribute("data-cursor-holder", "");
      holder.style.cssText = "position:fixed;top:50%;left:0;width:1px;height:1px;opacity:0;font-size:16px";
      document.body.append(holder);
      holder.focus({ preventScroll: true });
    }
    // After the chosen part; with none chosen, above the sign-off.
    changeBlocks((list) => { const chosen = list.findIndex((x) => x.id === selected), foot = list.findIndex((x) => x.type === "footer"), at = chosen >= 0 ? chosen + 1 : foot >= 0 ? foot : list.length;
      return [...list.slice(0, at), block, ...list.slice(at)]; });
    setSelected(block.id); setPanel(write ? { part: block.id } : null); setAddView("tiles"); setAnnouncement(e("added", { label: types(block.type) }));
    // Someone already doing the next thing (another part, the menu, a move) keeps the page where it is; words typed for the new part are not that.
    let elsewhere = false, handed = false, scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const inputs = ["pointerdown", "keydown", "wheel"] as const;
    const next = (event: Event) => { if (event.target !== holder) elsewhere = true; };
    const removeInputListeners = () => {
      for (const type of inputs) document.removeEventListener(type, next, { capture: true });
    };
    const hand = () => {
      if (handed) return;
      handed = true;
      taking.current = false;
      holder?.removeEventListener("blur", hand);
      if (pendingFocusRef.current?.blockId === block.id) pendingFocusRef.current = null;
      if (holder) {
        const words = holder.value;
        holder.remove();
        if (words) patchPart(block.id, { doc: richParagraphs(...words.split("\n")) });
      }
      if (scrollTimer === null && cleanupFocusRef.current === cancelPending) cleanupFocusRef.current = null;
    };
    const cancelPending = () => {
      elsewhere = true;
      if (scrollTimer !== null) { clearTimeout(scrollTimer); scrollTimer = null; }
      removeInputListeners();
      hand();
    };
    cleanupFocusRef.current = cancelPending;
    if (block.type === "text" && holder) {
      const targetHolder = holder;
      pendingFocusRef.current = { blockId: block.id, hand, isHolderFocused: () => document.activeElement === targetHolder };
      targetHolder.addEventListener("blur", hand);
    }
    for (const type of inputs) document.addEventListener(type, next, { capture: true, passive: true });
    // Bring the newly added part into view once the drawer finishes closing, unless the user already interacted elsewhere.
    scrollTimer = setTimeout(() => {
      scrollTimer = null;
      removeInputListeners();
      if (!elsewhere) {
        // Beside the email a block to be written shows its fields; bringing the block to the middle would scroll them away.
        const fields = write && !phone && wide;
        const added = document.querySelector<HTMLElement>(fields ? '[data-editor-drawer="part"]' : `[data-email-canvas] [data-block="${block.id}"]`);
        added?.scrollIntoView({ block: fields ? "nearest" : "center" });
      }
      if (block.type !== "text") hand();
      else if (handed && cleanupFocusRef.current === cancelPending) cleanupFocusRef.current = null;
    }, 350);
  }
  function removePart(id: string) {
    const label = name(id);
    if (draft.doc.blocks.length === 1) { notify.error(c("lastPart")); return; }
    changeBlocks((list) => list.filter((x) => x.id !== id));
    setSelected(null); setPanel(null); setAnnouncement(e("removed", { label }));
    notify.success(e("removed", { label }), { action: { label: e("undo"), onClick: () => setHistory(undo) } });
  }
  const movePart = (id: string, by: number) => { const at = partIndex(id); changeBlocks((list) => moveBlock(list, at, at + by)); setAnnouncement(e("moved", { label: name(id), position: at + by + 1, total: draft.doc.blocks.length })); };
  const copyPart = (id: string) => { const clone = newId(); changeBlocks((list) => list.flatMap((x) => x.id === id ? [x, { ...x, id: clone }] : [x])); setSelected(clone); setPanel(null); };
  const changeCover = (patch: Record<string, unknown>, key?: string) => change((x) => { const cover = { imageUrl: "", alt: "", ...x.doc.cover, ...patch };
    return { ...x, doc: { ...x.doc, cover: cover.fileId || cover.imageUrl ? cover : undefined } }; }, key);

  const noSubject = !draft.subject.trim();
  const audienceName = [...lists.filter((l) => draft.listIds.includes(l.id)), ...groups.filter((g) => draft.segmentIds.includes(g.id))].map((x) => x.name).join(", ") || r("noAudience");
  const counted = !draft.listIds.length ? undefined : estimate ? r("people", { count: estimate.eligible }) : r("counting");
  const back = `/workspaces/${tenantId}/newsletter/campaigns`;
  const blank = campaign.version === 1 && draft.doc.blocks.length <= 3 && draft.doc.blocks.every((block) => block.type === "header" || block.type === "text" || block.type === "footer");
  const statusLine = locked ? <span data-save-status="locked" className={missed ? "font-semibold text-destructive" : undefined}>{t(`status.${missed ? "missed" : dispatch.state}` as "status.draft")}</span>
    // A new newsletter says nothing about saving until the first change.
    : <span role="status" className="inline-flex items-center gap-1" data-save-status={shown}>{blank && !history.past.length && (shown === "saving" || shown === "saved") ? null
      : leads ? <button type="button" onClick={fix} data-save-reason="" className="relative text-start font-semibold text-foreground underline underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-3.5">{status}</button> : status}</span>;

  const panelProps = { tenantId, campaignId: campaign.id, campaignName: draft.name, senders, listIds: draft.listIds, segmentIds: draft.segmentIds, senderId: draft.senderId,
    replyToId: draft.replyToId, noSubject, checks, when, timeZone, dispatch, onDispatch: changeDispatch, testResult, onSendTest: sendTest, beforeReview,
    busy: shown === "saving" || shown === "invalid" || testSending, readerName: t("preview.firstName"), audienceName,
    onReader: () => { fromSend.current = true; setPanel("reader"); }, onPlace: (place: Place) => {
      fromSend.current = place !== "content";
      if (place !== "links") return setPanel(place === "content" ? null : place);
      const first = blockToFix(draft.doc.blocks);
      setPanel(first ? { part: first.id } : null);
    } };

  // Said on the page, and again in whichever drawer is over it.
  const clash = save === "conflict" && <Alert variant="destructive" data-save-conflict=""><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{e("conflict")}</span><LoadTheirVersion beforeLoad={() => setLoadingTheirs(true)} /></AlertDescription></Alert>;
  const notices = <>
    {clash}
    {save === "error" && <Alert variant="destructive" role="alert" data-save-error=""><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{e("saveFailed")}</span><Button type="button" variant="outline" className="min-h-11" onClick={() => void retrySave()} data-save-retry="">{addText("retry")}</Button></AlertDescription></Alert>}
    {locked && <>{!missed && <Alert data-locked><AlertDescription>{e(dispatch.state === "scheduled" ? "lockedScheduled" : "lockedFinished")}</AlertDescription></Alert>}<SendPanel mode="status" {...panelProps} /></>}
  </>;
  const card = "rounded-[20px] bg-card px-4 shadow-soft";
  const chosenTime = dispatch.scheduledAt ? { at: dispatch.scheduledAt } : when.mode === "later" && when.at ? zonedSchedule(when.at, timeZone) : null;
  const rows = <div className={card} data-editor-rows="">
    <EditorRow id="audience" icon={Users} tone="green" title={audienceName} sub={counted} onClick={locked ? undefined : () => setPanel("audience")} />
    <EditorRow id="mail" icon={Mail} tone="blue" title={noSubject ? r("noSubject") : draft.subject} sub={draft.preheader.trim() || r("noPreview")} onClick={locked ? undefined : () => setPanel("mail")} />
    {!phone && <EditorRow id="when" icon={Clock} tone="violet" title={r("when")} sub={chosenTime ? formatScheduled(chosenTime.at, timeZone, locale) : r("chooseBefore")} onClick={locked ? undefined : () => setPanel("when")} />}
  </div>;
  const part = panel && typeof panel === "object" && "part" in panel ? draft.doc.blocks.find((block) => block.id === panel.part) : undefined;
  // A part's options: in the left panel beside the email where there is room for both, a drawer otherwise.
  const beside = !phone && wide && Boolean(part) && !locked;
  const canvas = <EmailCanvas tenantId={tenantId} doc={draft.doc} firstName={t("preview.firstName")} ministryName={ministryName} selected={selected} onSelect={(id) => { setSelected(id); if (beside && id && id !== COVER && id !== part?.id) setPanel({ part: id }); }} onPatch={patchPart} onRemove={removePart}
    onMove={movePart} onCopy={copyPart} onAdd={() => { if (phone) setPanel("add"); else document.querySelector<HTMLElement>("[data-add-tiles] button")?.focus(); }} onReorder={(from, to) => changeBlocks((list) => moveBlock(list, from, to))} onOpenPart={(id) => setPanel({ part: id })} onPicture={(id) => setPanel(id === COVER ? { picture: COVER } : { part: id })} onEditorReady={handleEditorReady} disabled={locked} grip={!phone} toolsHidden={panel !== null && !beside} />;
  const menu = <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={r("more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuItem className="min-h-11" disabled={locked} onSelect={() => setPanel("rename")}><Pencil aria-hidden="true" />{r("rename")}</DropdownMenuItem>
      {phone && !locked && <><DropdownMenuItem className="min-h-11" disabled={!history.past.length} onSelect={() => setHistory(undo)}><Undo2 aria-hidden="true" />{e("undo")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" disabled={!history.future.length} onSelect={() => setHistory(redo)}><Redo2 aria-hidden="true" />{e("redo")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" disabled={locked} onSelect={() => setPanel("templates")}><LayoutTemplate aria-hidden="true" />{e("templates")}</DropdownMenuItem></>}
      <DropdownMenuItem className="min-h-11" onSelect={() => setPanel("reader")}><Eye aria-hidden="true" />{r("seeAs", { name: t("preview.firstName") })}</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>;

  const closing = useRef(closePanel);
  useEffect(() => { closing.current = closePanel; });
  useEffect(() => {
    if (!beside) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !(event.target as HTMLElement).closest?.("[role=dialog],[data-radix-popper-content-wrapper]")) closing.current();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [beside]);
  const openRow = useCallback((back: (() => void) | null) => setRowBack(back ? { back } : null), []);
  const doneButton = part && <button type="button" className="min-h-12 w-full shrink-0 rounded-full bg-[var(--hv-blue)] text-[15px] font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => { if (rowBack) rowBack.back(); else closePanel(); }} data-part-done="">{r("partDone")}</button>;
  /* While verses are chosen there is one button, "Use this passage": Done would close over the choice and lose it. */
  const options = part && <div className={cn("flex flex-col gap-3 [&:has([data-passage-use])>[data-part-done]]:hidden [&_[data-slot=native-select-wrapper]]:w-full", builderFields)}>
    <BlockSettings key={part.id} bare origin={origin} ministryName={ministryName} block={part} onChange={(patch, key) => patchPart(part.id, patch, key)} tenantId={tenantId} suggestions={suggestions} onRowOpen={openRow} />
    {doneButton}
  </div>;
  const titles = { audience: r("audience"), mail: r("mail"), when: r("when"), add: r("addBlock"), send: r("send"), design: e("design"), rename: r("rename") } as const;
  const simple = typeof panel === "string" && panel !== "templates" && panel !== "reader" && panel !== "sender" ? panel : null;

  return <div data-newsletter-editor data-builder-screen={phone ? "" : undefined} data-tablet-screen={phone ? "editor" : undefined} className={cn("min-w-0", phone ? "flex flex-col gap-3 pb-28" : "flex flex-col gap-4")} data-editable={!locked}>
    {phone ? <BuilderHeader title={draft.name || d("name")} savedNote="" status={statusLine} backHref={back} menu={menu} />
      : <header className="sticky top-0 z-30 -mx-1 flex items-center gap-3 bg-background px-1 py-2">
        <PhoneRoundButton asChild label={e("back")}><Link href={back}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Link></PhoneRoundButton>
        <div className="min-w-0 flex-1"><h1 className="truncate text-xl font-semibold">{draft.name || d("name")}</h1><p className="truncate text-[13px] text-muted-foreground has-[[data-save-reason]]:overflow-visible has-[[data-save-reason]]:whitespace-normal has-[[data-save-status]:empty]:[&_[data-dot]]:hidden">{r("title")}<span aria-hidden="true" data-dot="" className="mx-1.5 inline-block size-1 rounded-full bg-current align-middle" />{statusLine}</p></div>
        {!locked && <><Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" disabled={!history.past.length} aria-label={e("undo")} onClick={() => setHistory(undo)}><Undo2 aria-hidden="true" /></Button>
        <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" disabled={!history.future.length} aria-label={e("redo")} onClick={() => setHistory(redo)}><Redo2 aria-hidden="true" /></Button></>}
        <div role="group" aria-label={e("previewTitle")} data-density="comfortable" className="inline-grid shrink-0 grid-cols-2 gap-1 rounded-3xl bg-muted p-1">
          {(["computer", "phone"] as const).map((id) => <Button key={id} type="button" size="icon" variant="ghost" className={cn("size-10 rounded-full", device === id ? "bg-card shadow-soft hover:bg-card dark:bg-foreground/20 dark:hover:bg-foreground/20" : "text-muted-foreground")} aria-pressed={device === id} aria-label={r(`device.${id}`)} onClick={() => setDevice(id)}>
            {id === "computer" ? <Monitor aria-hidden="true" /> : <Smartphone aria-hidden="true" />}</Button>)}</div>
        {menu}
        <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={testSending} onClick={() => void sendTest()} data-send-test=""><Send aria-hidden="true" /><span className="max-xl:sr-only">{e("sendTest")}</span></Button>
        {!locked && <Button type="button" className="min-h-11 rounded-full px-6" onClick={() => setPanel("send")} data-next>{r("next")}</Button>}
      </header>}
    {notices}
    {!locked && !history.past.length && blank
      && <div className={card} data-start-template=""><EditorRow id="start-template" icon={LayoutTemplate} tone="teal" title={r("startWithTemplate")} onClick={() => setPanel("templates")} /></div>}
    {phone ? <>{rows}{canvas}
      {!locked && <div data-density="comfortable" className="fixed inset-x-0 bottom-0 z-20 flex gap-3 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" className={cn(builderMainButton, "flex-1 bg-card")} onClick={() => setPanel("add")} data-add-open><Plus aria-hidden="true" />{r("add")}</Button>
        <Button type="button" className={cn(builderMainButton, "flex-1")} onClick={() => setPanel("send")} data-next>{r("next")}</Button>
      </div>}</>
      : <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
        <div data-editor-panel="" className="flex min-w-0 flex-col gap-3 max-xl:order-last xl:pb-1">
          {beside && part ? <section className="rounded-[20px] bg-card p-4 shadow-soft" aria-label={types(part.type)} data-editor-drawer="part">
            <div className="mb-3 grid grid-cols-[44px_1fr_44px] items-center gap-2"><Button type="button" variant="ghost" size="icon" className="size-11 rounded-full bg-muted" aria-label={app("phoneBack")} onClick={() => { if (rowBack) rowBack.back(); else closePanel(); }}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
              <h2 className="truncate text-center text-[17px] font-semibold">{rowBack ? r("rowTitle") : types(part.type)}</h2></div>
            {options}</section> : <>{rows}
          {!locked && <><div className={card}><EditorRow id="design" icon={Palette} tone="fuchsia" title={e("design")} sub={r("designHint")} onClick={() => setPanel("design")} />
              <EditorRow id="templates" icon={LayoutTemplate} tone="teal" title={e("templates")} onClick={() => setPanel("templates")} /></div>
            <section className="rounded-[20px] bg-card p-4 shadow-soft" aria-label={r("addToEmail")}><h2 className="mb-3 text-[15px] font-semibold">{r("addToEmail")}</h2><AddParts view={addView} onView={setAddView} origin={origin} tenantId={tenantId} copy={copy} ministryName={ministryName} onAdd={addPart} /></section></>}</>}
        </div>
        <div className="min-w-0 rounded-[20px] bg-muted/50 px-4 pt-4 pb-6">
          <div className={cn("mx-auto w-full", device === "phone" ? "max-w-[375px]" : "max-w-[600px]")}>{canvas}</div>
        </div>
      </div>}

    <div role="status" aria-live="polite" className="sr-only">{announcement}</div>
    <PhoneSheet open={simple !== null} onOpenChange={(open) => { if (!open) closePanel(); }}>
      {simple && <PhoneSheetContent fit title={titles[simple]} closeLabel={app("phoneBack")} className="overflow-y-auto" data-editor-drawer={simple} onCloseAutoFocus={(event) => { if (taking.current) event.preventDefault(); }}>
        <div className={cn("flex flex-col gap-4 [&_[data-slot=native-select-wrapper]]:w-full", builderFields)}>
          {clash}
          {simple === "audience" && <AudienceFields tenantId={tenantId} lists={lists} groups={groups} listIds={draft.listIds} segmentIds={draft.segmentIds} onSelection={(listIds, segmentIds) => change((x) => ({ ...x, listIds, segmentIds }), "selection")} />}
          {simple === "mail" && <>
            <div className="space-y-2"><Label htmlFor="nl-subject">{e("subject")}</Label><Input id="nl-subject" maxLength={150} placeholder={r("noSubject")} value={draft.subject} onChange={(ev) => change((x) => ({ ...x, subject: ev.target.value,
              // Until it is renamed by hand, the name follows the subject; it is never empty.
              name: x.name === x.subject.slice(0, 100).trim() || x.name === d("name") || x.name === e("draft") ? ev.target.value.slice(0, 100).trim() || e("draft") : x.name }), "subject")} /></div>
            <div className="space-y-2"><Label htmlFor="nl-preheader">{e("previewText")}</Label><Input id="nl-preheader" maxLength={200} value={draft.preheader} onChange={(ev) => change((x) => ({ ...x, preheader: ev.target.value }), "preheader")} /></div>
            <SenderFields onSetUp={() => setPanel("sender")} senders={senders} senderId={draft.senderId} replyToId={draft.replyToId} onIdentity={(key, id) => change((x) => ({ ...x, [key]: id }))} /></>}
          {simple === "when" && <WhenFields when={when} onWhen={setWhen} timeZone={timeZone} />}
          {simple === "rename" && <div className="space-y-2"><Label htmlFor="nl-name">{e("name")}</Label><Input id="nl-name" maxLength={100} value={draft.name} onChange={(ev) => change((x) => ({ ...x, name: ev.target.value }), "name")} /></div>}
          {simple === "add" && <>{addView === "tiles" && <div><EditorRow id="design" icon={Palette} tone="fuchsia" title={e("design")} sub={r("designHint")} onClick={() => setPanel("design")} /></div>}<AddParts view={addView} onView={setAddView} origin={origin} tenantId={tenantId} copy={copy} ministryName={ministryName} onAdd={addPart} /></>}
          {simple === "design" && <DesignPanel brand={draft.doc.brand} onChange={changeBrand} onSave={() => void saveKit()} saving={kitSaving} onDone={closePanel} />}
          {simple === "send" && <SendPanel mode="send" {...panelProps} />}
        </div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(part) && !beside} onOpenChange={(open) => { if (!open) closePanel(); }}>
      {part && <PhoneSheetContent fit title={rowBack ? r("rowTitle") : types(part.type)} closeLabel={app("phoneBack")} back={rowBack ? { label: r("allRows"), onBack: rowBack.back } : undefined} className="overflow-y-auto" data-editor-drawer="part">
        {clash}{options}</PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(panel && typeof panel === "object" && "picture" in panel)} onOpenChange={(open) => { if (!open) setPanel(null); }}>
      <PhoneSheetContent fit title={e("coverTitle")} closeLabel={app("phoneBack")} className="overflow-y-auto" data-editor-drawer="cover">
        <ImagePicker tenantId={tenantId} id="nl-cover" label={e("coverTitle")} fileId={draft.doc.cover?.fileId} url={draft.doc.cover?.imageUrl ?? ""} alt={draft.doc.cover?.alt ?? ""} decorative={draft.doc.cover?.decorative} requireAlt={false} onChange={changeCover} />
      </PhoneSheetContent>
    </PhoneSheet>

    <SenderDrawer tenantId={tenantId} open={panel === "sender"} onClose={() => { if (fromSend.current) closePanel(); else setPanel("mail"); router.refresh(); }} />

    <PhoneSheet open={panel === "templates"} onOpenChange={(open) => { if (!open) closePanel(); }}>
      <PhoneSheetContent title={t("pickTemplate")} closeLabel={app("phoneBack")} className="overflow-y-auto lg:!max-w-5xl" data-editor-drawer="templates">
        <TemplatePicker brand={draft.doc.brand} ministryName={ministryName} onPick={setPendingTemplate} />
      </PhoneSheetContent>
    </PhoneSheet>
    <Dialog open={pendingTemplate !== null} onOpenChange={(open) => !open && setPendingTemplate(null)}><DialogContent><DialogHeader><DialogTitle>{t("pickTemplateReplace")}</DialogTitle></DialogHeader>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={() => setPendingTemplate(null)}>{t("cancel")}</Button>
        <Button type="button" className="min-h-11" onClick={() => pendingTemplate && applyTemplate(pendingTemplate)}>{t("replace")}</Button></div></DialogContent></Dialog>
    <PhoneSheet open={panel === "reader"} onOpenChange={(open) => { if (!open) closePanel(); }}>
      <PhoneSheetContent title={r("seeAs", { name: t("preview.firstName") })} closeLabel={app("phoneBack")} className="max-h-[92dvh] overflow-y-auto lg:!max-w-3xl" data-editor-drawer="reader">
        <EmailPreview tenantId={tenantId} doc={draft.doc} preheader={draft.preheader} ministryName={ministryName} firstName={t("preview.firstName")} />
      </PhoneSheetContent>
    </PhoneSheet>
    <ConfirmDialog open={askLeave} onOpenChange={(open) => { if (!open) setDestination(null); }} title={r("leaveTitle")} description={r("leaveBody")} confirmLabel={r("leave")} cancelLabel={r("stay")} onConfirm={async () => { leave(); }} />
  </div>;
}
