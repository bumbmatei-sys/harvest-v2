/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-display.tsx (reply composer under the thread); code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useVisualViewport } from "@/hooks/use-visual-viewport";
import { useBackLayer } from "@/hooks/use-back-layer";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { ChevronDown, Paperclip, Send, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RichTextEditor } from "@/components/rich-text/lazy-rich-text-editor";
import { RecipientField, type Person } from "@/components/office/mail/recipient-field";
import { FileKind } from "@/components/office/mail/mail-avatar";
import { plainText, sanitizeRichText, type RichDoc } from "@/lib/rich-text";
import { fileSize, maxAttachmentData, OfficeApiError, undoMilliseconds, validEmail, type ComposeMode, type Draft, type DraftContent, type MailApi, type OutgoingAttachment, type Sent } from "@/lib/office/mail";
import { notify } from "@/lib/toast";

/** A file in the composer: kept from the forwarded message, or added from the device. */
export type ComposeFile = { name: string; size: number; /** Of a forwarded file, which travels by reference. */ mimeType?: string; value: OutgoingAttachment };
/** What the composer opens with. A `draftRef` without text loads the saved draft first (some mailboxes list drafts without bodies). */
export type ComposeSeed = { draftRef?: string; to?: string[]; cc?: string[]; bcc?: string[]; subject?: string; body?: string; doc?: unknown; mode?: ComposeMode; messageRef?: string; files?: ComposeFile[]; known?: Person[];
  /** The message being answered or forwarded, shown closed under the text. */
  quote?: { heading: string; text: string } };
type Status = "idle" | "saving" | "saved" | "failed" | "conflict" | "sending" | "sendFailed";

/**
 * A send that got no answer, by the draft that kept it, while the page is open. Sent again with everything the same it keeps its key, so the mailbox
 * delivers it once; anything else (a word, its formatting, a file) is asked about, as the mailbox refuses one key for two different mails.
 */
type Unanswered = { key: string; mail: string };
const unansweredDrafts = new Map<string, Unanswered>();
/** The editor's document for plain text: one paragraph per line. */
const textDoc = (text: string): RichDoc => ({ type: "doc", content: text.split("\n").map((line) => line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" }) });
const draftFiles = (draft: Draft): ComposeFile[] => (draft.attachments ?? []).map((value) => "data" in value
  ? { name: value.name, size: Math.floor(value.data.length * 3 / 4), value } : { name: value.sourceRef, size: 0, value });
const base64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/**
 * Write, reply, reply all and forward. A draft lives in the connected mailbox and is saved only by an explicit action, with the provider's version as the
 * guard, so two tabs cannot silently overwrite each other. Where the mailbox cannot send yet, Send stays visible but disabled with a short notice; where it
 * can, a sent message waits a few seconds in the mailbox so it can be taken back.
 */
export function MailComposer({ tenantId, api, connectionId, seed, canSend, onClose, onKept, onSaved, onDeleted, onSent, onReconnect, onDirtyChange, phone = false, from }: {
  tenantId: string; api: MailApi; connectionId: string; seed: ComposeSeed; canSend: boolean; onClose: () => void; /** Closing kept the message as a draft. */ onKept: () => void; onSaved: (draft: Draft) => void; onDeleted: (ref: string) => void;
  onSent: (sent: Sent) => void; onReconnect: () => void;
  /** Tells the page whether leaving would lose text, so it can ask before replacing this pane. */
  onDirtyChange: (dirty: boolean) => void;
  /** Phones: full screen, with Send in the top bar. */
  phone?: boolean;
  /** The sending address, shown on phones. */
  from?: string;
}) {
  const t = useTranslations("OfficeMail"), c = useTranslations("OfficeMail.compose");
  const [needsLoad] = useState(() => !!seed.draftRef && seed.body === undefined);
  const [loading, setLoading] = useState<"loading" | "failed" | "ready">(needsLoad ? "loading" : "ready");
  const [to, setTo] = useState(seed.to ?? []), [cc, setCc] = useState(seed.cc ?? []), [bcc, setBcc] = useState(seed.bcc ?? []);
  const [typing, setTyping] = useState({ to: "", cc: "", bcc: "" });
  const [copies, setCopies] = useState(Boolean(seed.cc?.length || seed.bcc?.length));
  const [subject, setSubject] = useState(seed.subject ?? "");
  const [doc, setDoc] = useState<RichDoc | null>(() => sanitizeRichText(seed.doc) ?? (seed.body ? textDoc(seed.body) : null));
  const [files, setFiles] = useState<ComposeFile[]>(seed.files ?? []);
  const [link, setLink] = useState<{ mode?: ComposeMode; messageRef?: string }>({ mode: seed.mode, messageRef: seed.messageRef });
  const [ref, setRef] = useState(seed.draftRef ?? null), [version, setVersion] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle"), [error, setError] = useState<string | null>(null), [dirty, setDirty] = useState(false), [discard, setDiscard] = useState(false);
  // One request id per composer, so a retried first save can never create a second draft.
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null), [quoted, setQuoted] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const view = useVisualViewport(phone);
  const requestId = useRef<string>(crypto.randomUUID()), first = useRef<HTMLInputElement>(null), picker = useRef<HTMLInputElement>(null) ;

  useEffect(() => {
    if (!needsLoad || !seed.draftRef) return;
    const controller = new AbortController();
    api.draft(connectionId, seed.draftRef, controller.signal).then((result) => {
      if (result.state === "reconnect_needed") return onReconnect();
      if (result.state !== "available") return setLoading("failed");
      const draft = result.data;
      setTo(draft.to); setCc(draft.cc ?? []); setBcc(draft.bcc ?? []); setCopies(Boolean(draft.cc?.length || draft.bcc?.length)); setSubject(draft.subject);
      setDoc(sanitizeRichText(draft.doc) ?? (draft.body ? textDoc(draft.body) : null)); setFiles(draftFiles(draft)); setLink({ mode: draft.mode, messageRef: draft.messageRef });
      setVersion(draft.version ?? null); setLoading("ready");
    }, (failure: unknown) => { if (!(failure instanceof DOMException && failure.name === "AbortError")) setLoading("failed"); });
    return () => controller.abort();
  }, [api, connectionId, needsLoad, seed.draftRef, onReconnect]);
  // A new message starts in To; a reply starts in the text.
  const answering = seed.mode === "reply" || seed.mode === "replyAll";
  useEffect(() => { if (loading === "ready" && !answering) first.current?.focus(); }, [loading, answering]);

  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  // Counts changes, so a save that finishes after more typing does not call the newer text saved.
  const edits = useRef(0);
  // The fields are locked while the message leaves or the composer closes, and Send waits for files still being read.
  const [closing, setClosing] = useState(false), [attaching, setAttaching] = useState(false);
  const locked = status === "sending" || closing;
  const edit = <T,>(set: (value: T) => void) => (value: T) => { edits.current += 1; set(value); setDirty(true); if (status !== "saving" && status !== "sending") setStatus("idle"); setError(null); };

  const text = doc ? plainText(doc) : "";
  /** The chips and whatever is still half typed in To, Cc or Bcc: a person typed there is never left out. */
  const recipients = () => {
    const merge = (list: string[], pending: string) => [...list, ...pending.split(/[,;\s]+/).filter((value) => value && !list.some((item) => item.toLowerCase() === value.toLowerCase()))];
    return { to: merge(to, typing.to), cc: merge(cc, typing.cc), bcc: merge(bcc, typing.bcc) };
  };
  /** Says what is missing and puts the cursor there. */
  const fail = (message: string, field: "to" | "cc" | "bcc" | "subject" | "body") => {
    setError(message);
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(field === "body" ? '[role="textbox"][aria-multiline="true"]' : field === "subject" ? "#mail-subject" : `[data-recipient-input="${field}"]`)?.focus());
  };
  /** Makes the half-typed addresses into chips, or says which one is not an address. */
  const takeRecipients = () => {
    const lists = recipients(), all = [...lists.to, ...lists.cc, ...lists.bcc];
    const wrong = all.find((value) => !validEmail(value));
    const long = (["to", "cc", "bcc"] as const).find((key) => lists[key].length > 20);
    if (long) { fail(c("recipientsMax"), long); return null; }
    if (wrong) { fail(c("recipientInvalid", { value: wrong }), (["to", "cc", "bcc"] as const).find((key) => lists[key].includes(wrong))!); return null; }
    setTo(lists.to); setCc(lists.cc); setBcc(lists.bcc); setTyping({ to: "", cc: "", bcc: "" });
    return lists;
  };
  const content = ({ to, cc, bcc } = recipients()): DraftContent => ({ to, subject, body: text, ...(cc.length && { cc }), ...(bcc.length && { bcc }), ...(doc && text && { doc }), ...(link.mode && { mode: link.mode }),
    ...(link.messageRef && { messageRef: link.messageRef }), ...(files.length && { attachments: files.map((file) => file.value) }) });
  const empty = !to.length && !cc.length && !bcc.length && !typing.to.trim() && !typing.cc.trim() && !typing.bcc.trim() && !subject.trim() && !text.trim() && !files.length;
  async function save(): Promise<boolean> {
    const lists = takeRecipients();
    if (!lists) return false;
    setStatus("saving"); setError(null);
    const at = edits.current, message = content(lists);
    try {
      const result = ref && version ? await api.updateDraft(connectionId, ref, version, message) : ref ? await api.draft(connectionId, ref).then((current) => current.state === "available" && current.data.version ? api.updateDraft(connectionId, ref, current.data.version, message) : current) : await api.createDraft(connectionId, message, requestId.current);
      if (result.state === "reconnect_needed") { onReconnect(); return false; }
      if (result.state !== "available") { setStatus("failed"); return false; }
      const saved = result.data as Draft, unchanged = edits.current === at;
      setRef(saved.ref); setVersion(saved.version ?? null); onSaved(saved);
      if (unanswered.current) unansweredDrafts.set(saved.ref, unanswered.current);
      // Text typed while the save was on its way is not in the mailbox yet.
      setStatus(unchanged ? "saved" : "idle"); if (unchanged) setDirty(false);
      return unchanged;
    } catch (failure) { setStatus(failure instanceof OfficeApiError && failure.conflict ? "conflict" : "failed"); return false; }
  }

  const errors = useTranslations("SaveAnswer");
  // One key for one mail: the same press again is the same delivery.
  const keys = useRef(new Map<string, string>());
  // A send from here, or from this draft before, that got no answer: other words after it would be a second mail, so the person is asked.
  const unanswered = useRef<Unanswered | null>(seed.draftRef ? unansweredDrafts.get(seed.draftRef) ?? null : null), [asking, setAsking] = useState<((yes: boolean) => void) | null>(null);
  async function send() {
    const lists = takeRecipients();
    if (!lists) return;
    if (!lists.to.length) return fail(c("needRecipient"), "to");
    if (!subject.trim()) return fail(c("needSubject"), "subject");
    if (!text.trim() && !files.length && link.mode !== "forward") return fail(c("needBody"), "body");
    const mail = JSON.stringify(content(lists)), before = unanswered.current;
    if (before && before.mail !== mail) {
      const again = await new Promise<boolean>((resolve) => setAsking(() => resolve));
      setAsking(null);
      if (!again) return;
    }
    setStatus("sending"); setError(null);
    const reused = before?.mail === mail;
    const key = reused ? before.key : keys.current.get(mail) ?? crypto.randomUUID();
    keys.current.set(mail, key);
    // Whether the mail itself was asked to leave: a check that fails before that sent nothing.
    let left = false;
    try {
      const outgoing = { ...content(lists), sendAt: new Date(Date.now() + undoMilliseconds).toISOString() };
      const review = await api.reviewMail(connectionId, outgoing);
      if (review.state === "reconnect_needed") return onReconnect();
      if (review.state !== "available") return setStatus("sendFailed");
      left = true;
      const result = await api.sendMail(connectionId, outgoing, review.data.reviewToken, key);
      if (result.state === "reconnect_needed") return onReconnect();
      if (result.state !== "available") return setStatus("sendFailed");
      keys.current.delete(mail); unanswered.current = null;
      if (ref) unansweredDrafts.delete(ref);
      // The saved draft has become the message; taking the message back makes a draft again.
      if (ref) { await api.deleteDraft(connectionId, ref).catch(() => undefined); onDeleted(ref); }
      setDirty(false); onSent(result.data);
    } catch (failure) {
      const status = failure instanceof OfficeApiError ? failure.status : 0;
      if (left && (status === 0 || status >= 500)) {
        unanswered.current = { key, mail };
        if (ref) unansweredDrafts.set(ref, unanswered.current);
        setStatus("idle"); setError(errors("maybeSavedSafe"));
      } else if (left && reused && failure instanceof OfficeApiError && failure.conflict) {
        // The mailbox will not take that key again (it may keep a draft its own way): it is dropped, and the person is asked.
        keys.current.delete(mail);
        unanswered.current = { key: "", mail: "" };
        if (ref) unansweredDrafts.set(ref, unanswered.current);
        setStatus("idle");
        await send();
      } else setStatus("sendFailed");
    }
  }

  async function attach(list: FileList | null) {
    setAttaching(true);
    try { await read(list); } finally { setAttaching(false); }
  }
  async function read(list: FileList | null) {
    const added = await Promise.all(Array.from(list ?? []).map(async (file) => ({ name: file.name.slice(0, 200) || "file", size: file.size, value: { name: file.name.slice(0, 200) || "file", mimeType: /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream", data: await base64(file) } })));
    const next = [...files, ...added];
    if (next.length > 10 || next.reduce((total, file) => total + ("data" in file.value ? file.value.data.length : 0), 0) > maxAttachmentData) return setError(c("attachmentsTooLarge"));
    edit(setFiles)(next);
  }

  async function remove() {
    if (!ref) return;
    const result = await api.deleteDraft(connectionId, ref);
    if (result.state !== "available") throw new OfficeApiError(0);
    notify.success(c("deleted")); onDeleted(ref); onClose();
  }

  // Closing keeps what was written as a draft and says so. Where it cannot be saved (nothing to save, a wrong address, a failure) it asks instead.
  const close = () => {
    if (locked) return;
    if (!dirty) return onClose();
    if (empty || [...recipients().to, ...recipients().cc, ...recipients().bcc].some((value) => !validEmail(value))) return setDiscard(true);
    setClosing(true);
    // A failed or conflicting save must not trap the person in the composer: it asks whether to discard.
    void save().then((kept) => { setClosing(false); if (kept) { onKept(); onClose(); } else setDiscard(true); });
  };
  // On a phone Back does what the X does; with unsaved text, leaving the page or the tab asks first.
  useBackLayer({ open: phone, mayClose: () => { close(); return false; } });
  const away = useUnsavedChangesGuard(dirty);
  const discardNow = () => { if (dirty) setDiscard(true); else onClose(); };
  const heading = link.mode === "forward" ? c("forwardTitle") : link.mode === "replyAll" ? c("replyAllTitle") : link.mode === "reply" ? c("replyTitle") : c("title");
  const sendButton = <Button type="button" className="h-[46px] rounded-full px-5" disabled={!canSend || status === "sending" || attaching || closing || (phone && !recipients().to.length)} aria-describedby={canSend ? undefined : "send-off"} onClick={() => void send()} data-testid="send">
    {status === "sending" ? <Spinner /> : <Send aria-hidden="true" />}{status === "sending" ? c("sending") : c("send")}</Button>;
  const top = <header data-density="comfortable" className={cn("flex shrink-0 items-center gap-3 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2", !phone && "lg:px-6 lg:pt-3 xl:[[data-list-toggle]_&]:ps-[76px]")}>
    <Button type="button" variant="outline" size="icon" className="size-[46px] rounded-full shadow-soft" aria-label={c("close")} disabled={locked} onClick={close} data-testid="composer-close"><X aria-hidden="true" /></Button>
    <h2 className={phone ? "sr-only" : "min-w-0 flex-1 truncate text-[17px] font-semibold"}>{heading}</h2>
    {phone && <span className="flex-1" />}
    {phone && sendButton}
  </header>;
  const skeleton = <div className="flex-1 space-y-4 p-4" role="status" aria-busy="true" aria-label={c("loading")}><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (loading === "loading") return <div className="flex min-h-0 flex-1 flex-col">{top}{skeleton}</div>;
  if (loading === "failed") return <div className="flex flex-1 flex-col">{top}<div className="p-4"><Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-2">{c("loadFailed")}<Button type="button" variant="outline" size="responsive" onClick={onClose}>{c("close")}</Button></AlertDescription></Alert></div></div>;

  const known = seed.known ?? [];
  const toggle = !copies && (phone
    ? <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground" aria-label={c("showCcBcc")} onClick={() => setCopies(true)} data-testid="show-copies"><ChevronDown aria-hidden="true" /></Button>
    : <Button type="button" variant="ghost" size="responsive" className="shrink-0 text-muted-foreground" onClick={() => setCopies(true)} data-testid="show-copies">{c("showCcBcc")}</Button>);
  const type = (key: keyof typeof typing) => (value: string) => edit(setTyping)({ ...typing, [key]: value });
  const tool = "size-11";
  // Files go straight to the mailbox with the message, so they can only be added where it can send.
  const clip = canSend && <Button type="button" variant="ghost" size="icon" className={tool} aria-label={c("attach")} onClick={() => picker.current?.click()}><Paperclip aria-hidden="true" /></Button>;
  const bin = ref ? <ConfirmDialog tone="destructive" title={c("deleteTitle")} description={c("deleteBody")} confirmLabel={c("deleteConfirm")} cancelLabel={t("account.cancel")} failedLabel={c("deleteFailed")} onConfirm={remove}
    trigger={<Button type="button" variant="ghost" size="icon" className={tool} aria-label={c("delete")} data-testid="delete-draft"><Trash2 aria-hidden="true" /></Button>} />
    : <Button type="button" variant="ghost" size="icon" className={tool} aria-label={c("discard")} onClick={discardNow} data-testid="discard"><Trash2 aria-hidden="true" /></Button>;
  // Phones: attach leads the formats and the bin ends the bar.
  const tools = phone ? <span className="ms-auto flex">{bin}</span> : <>{clip}{bin}</>;
  const notices = <>
    {error && <FieldError role="alert" data-testid="composer-error">{error}</FieldError>}
    {status === "failed" && <Alert variant="destructive" role="alert" data-testid="save-failed"><AlertDescription>{c("saveFailed")}</AlertDescription></Alert>}
    {status === "sendFailed" && <Alert variant="destructive" role="alert" data-testid="send-failed"><AlertDescription>{c("sendFailed")}</AlertDescription></Alert>}
    {status === "conflict" && <Alert variant="destructive" role="alert" data-testid="save-conflict"><AlertDescription>{c("conflict")}</AlertDescription></Alert>}
  </>;
  // Said beside the tools, not in a pop-up that would cover them.
  const saved = status === "saved" && <p role="status" className="text-xs text-muted-foreground" data-testid="draft-saved">{c("saved")}</p>;
  const sendOff = !canSend && <p id="send-off" className="text-xs text-muted-foreground" data-testid="send-off">{c("sendOff")}</p>;
  const discardDialog = <ConfirmDialog open={discard} onOpenChange={setDiscard} tone="destructive" title={c("discardTitle")} description={c("discardBody")} confirmLabel={c("discard")} cancelLabel={t("account.cancel")} onConfirm={() => { setDiscard(false); onClose(); }} />;
  const leaveDialog = <ConfirmDialog open={away.destination !== null} onOpenChange={(open) => { if (!open) away.setDestination(null); }} tone="destructive" title={c("discardTitle")} description={c("discardBody")} confirmLabel={c("discard")} cancelLabel={t("account.cancel")} onConfirm={away.leave} />;

  return <form ref={form} className="flex min-h-0 flex-1 flex-col bg-background" style={view ? { position: "fixed", insetInline: 0, top: view.top, height: view.height } : undefined} onSubmit={(event) => { event.preventDefault(); void save(); }}
    onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); if (!empty && status !== "saving" && !locked) void save(); } }} data-testid="composer" aria-label={heading}>
    {top}
    <div className={cn("min-h-0 flex-1 overflow-y-auto", phone ? "flex flex-col px-4" : "px-3.5 pb-3 lg:px-6")} inert={locked}>
      {/* Phones write straight on the page; wider screens on a card. */}
      <div className={phone ? "flex flex-1 flex-col" : "min-h-full rounded-[22px] border bg-card px-4 pb-4 shadow-soft"}>
        <RecipientField tenantId={tenantId} field="to" label={c("to")} values={to} onChange={edit(setTo)} text={typing.to} onText={type("to")} known={known} inputRef={first} trailing={toggle} phone={phone} />
        {copies && <>
          <RecipientField tenantId={tenantId} field="cc" label={c("cc")} values={cc} onChange={edit(setCc)} text={typing.cc} onText={type("cc")} known={known} phone={phone} />
          <RecipientField tenantId={tenantId} field="bcc" label={c("bcc")} values={bcc} onChange={edit(setBcc)} text={typing.bcc} onText={type("bcc")} known={known} phone={phone} />
        </>}
        {phone && from && <div className="flex min-h-14 shrink-0 items-center gap-2 border-b text-[15px]" data-testid="compose-from"><span className="shrink-0 text-muted-foreground after:content-[':']">{c("from")}</span><span className="min-w-0 truncate">{from}</span></div>}
        <div className={cn("flex shrink-0 items-center border-b focus-within:border-ring", phone ? "min-h-14 gap-2" : "min-h-[52px] gap-3")}><label htmlFor="mail-subject" className={cn("shrink-0 text-[15px] text-muted-foreground", phone ? "after:content-[':']" : "w-14")}>{c("subject")}</label>
          <Input id="mail-subject" type="text" maxLength={500} value={subject} onChange={(event) => edit(setSubject)(event.target.value)} className="h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent" /></div>
        <div className="py-2"><RichTextEditor value={doc} label={c("body")} autoFocus={answering} onChange={edit(setDoc)} toolbarSlot={toolbar} tools={tools} leadingTools={phone ? clip : undefined} /></div>
        {files.length > 0 && <ul className="flex flex-col gap-2 pb-3" aria-label={t("thread.attachments")}>{files.map((file, index) => <li key={`${file.name}-${index}`} className="flex items-center gap-3 rounded-[15px] bg-muted py-1 ps-3 pe-1" data-testid="compose-attachment">
          <FileKind name={file.name} mimeType={file.mimeType ?? ("mimeType" in file.value ? file.value.mimeType : "")} className="size-10 rounded-[9px]" />
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{file.name}</span>{file.size > 0 && <span className="block text-[13px] text-muted-foreground">{fileSize(file.size)}</span>}</span>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={c("removeAttachment", { name: file.name })} onClick={() => edit(setFiles)(files.filter((_, at) => at !== index))}><X aria-hidden="true" /></Button></li>)}</ul>}
        {seed.quote && <div className="border-s-[3px] ps-3 text-[14.5px] text-muted-foreground" data-testid="compose-quote">
          <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start gap-2 px-0 font-normal hover:bg-transparent" aria-expanded={quoted} onClick={() => setQuoted(!quoted)}><span className="truncate">{seed.quote.heading}</span><ChevronDown className={quoted ? "rotate-180" : undefined} aria-hidden="true" /></Button>
          <p className={quoted ? "whitespace-pre-wrap break-words" : "truncate"}>{seed.quote.text}</p></div>}
        {/* Text, files and the quoted mail follow one another; the space left over still starts writing. */}
        {phone && <div className="min-h-11 flex-1" aria-hidden="true" onClick={() => form.current?.querySelector<HTMLElement>('[role="textbox"][aria-multiline="true"]')?.focus()} />}
      </div>
    </div>
    <input ref={picker} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="attach-input" onChange={(event) => { void attach(event.target.files); event.target.value = ""; }} />
    <footer className={cn("shrink-0", phone ? "pb-[env(safe-area-inset-bottom)]" : "space-y-2 px-3.5 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6")} inert={locked}>
      <div className={phone ? "space-y-1 px-4 pb-1 empty:hidden" : "contents"}>
        {notices}
        {sendOff}
        {saved}
      </div>
      <div data-density="comfortable" className={cn("flex items-center gap-3", phone && "border-t bg-background px-2 py-1")}>
        {!phone && sendButton}
        <div ref={setToolbar} className={cn("flex flex-1 items-center justify-center", phone ? "min-h-11 [&>[role=toolbar]]:w-full" : "min-h-[52px] rounded-full border bg-card px-2 shadow-soft lg:flex-none")} />
      </div>
    </footer>
    {discardDialog}
    {leaveDialog}
    <ConfirmDialog tone="neutral" centered open={asking !== null} onOpenChange={(next) => { if (!next) asking?.(false); }} title={c("maybeSent")} confirmLabel={c("sendAgain")} cancelLabel={t("account.cancel")} onConfirm={() => { asking?.(true); }} />
  </form>;
}
