"use client";
import { SignInAgainLine } from "@/components/sign-in-again";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ownSave, unanswered, useAutosave, useSaveThenLeave, type AutosaveResult } from "@/hooks/use-autosave";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Inbox, Check, ChevronDown, ChevronRight, CircleAlert, Copy, Ellipsis, ExternalLink, Eye, Loader2, Pencil, Pin, PinOff, Redo2, Share2, SlidersHorizontal, Star, Undo2, Upload, Users } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NextStep, NextStepForm, NextStepItems } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { notify } from "@/lib/toast";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useCrmRequest } from "@/components/crm/request";
import { useDefaultEnd, VisitorForm } from "@/components/forms/hosted-form";
import { PublicForm } from "@/components/forms/public-form";
import { useHomePin } from "@/components/home/use-home-pin";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { PillRow } from "@/components/phone-nav/page-pills";
import { useIsMobile } from "@/hooks/use-mobile";
import { BuildCanvas } from "@/components/crm/forms/build-canvas";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { FormSettingsPanel, type Destination, type Member } from "@/components/crm/forms/form-settings";
import { useFormPrefs } from "@/components/crm/forms/use-form-prefs";
import { commit, formDefinitionSchema, formIssues, formLimits, redo, startHistory, undo, type FormDefinition, type FormDestination, type FormSettings } from "@/lib/crm-forms";
import { sameJson } from "@/lib/same-json";
import { signupPath, stampNewsletterForm } from "@/lib/newsletter-signup";
import { NewsletterSharePanel, NewsletterSignupsPanel, type NewsletterEditorData } from "@/components/newsletter/signup-form-panels";

export type Publication = { slug: string; state: "published" | "retired"; versionId: string | null };
type Tab = "build" | "settings" | "preview" | "share" | "signups";
type Save = "saved" | "saving" | "error" | "conflict" | "rejected";
const AUTOSAVE_MS = 900;

/** A starting address from the title; the server enforces the final rules (lowercase letters, digits and single hyphens, 3 to 64 characters). */
function suggestSlug(title: string) {
  return title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
}
const slugPattern = /^[a-z0-9]([a-z0-9-]{1,62}[a-z0-9])$/;

function destinationOf(value: string): FormDestination | null {
  if (!value) return null;
  return value.startsWith("pipeline:") ? { type: "pipeline", pipelineId: value.slice("pipeline:".length) } : { type: value as "people" | "organizations" };
}

/**
 * The CRM forms builder. Top bar: Build / Settings / Preview, open, copy link, Publish and More (Answers, Undo, Redo, Favorite, Duplicate).
 * Build edits the form on a canvas; Settings is a collapsible sidebar beside the live form (including the End page on both phone and computer);
 * Preview is the form as a respondent sees it. Drafts autosave. Publish, Unpublish, Copy link and Open call the server's publication endpoint;
 * where the server does not serve hosted forms (production) the controls say so. Editing a published form saves a new draft; the live version
 * stays until the next Publish.
 */
export function FormEditor({ canAddTask = false, origin, tenantId, formId, initial, revision, destinations, members, invite, responseCount, publication: initialPublication, unpublishedChanges, hostedAvailable, ministryName, newsletter, initialTab, pinned }: { origin: string;
  /** Given on the forms screen: whether this form is pinned to Home (offers Pin to Home in •••). */ pinned?: boolean;
  /** Present for a newsletter sign-up form: the same builder with the sign-up settings, a share panel and the counts. */
  newsletter?: NewsletterEditorData; initialTab?: Tab;
  ministryName?: string; /** "Next step": this member may add tasks. */ canAddTask?: boolean; tenantId: string; formId: string; initial: FormDefinition; revision: number; destinations: Destination[]; members: Member[]; invite?: { tenantId: string; owner: boolean } | null;
  responseCount: number; publication: Publication | null; unpublishedChanges: boolean;
  /** False when this environment does not serve hosted forms (production); the controls then say so instead of acting. */
  hostedAvailable: boolean;
}) {
  const router = useRouter();
  const pin = useHomePin(tenantId, "form", formId, pinned ?? false);
  const { prefs, favorite } = useFormPrefs(tenantId);
  const starred = prefs.favorites.includes(formId);
  const t = useTranslations("CrmForms"), tb = useTranslations("CrmForms.bar");
  const next = useTranslations("NextStep"), [stepping, setStepping] = useState<NextStepAction | null>(null);
  const th = useTranslations("HostedForm"), defaultEnd = useDefaultEnd();
  const request = useCrmRequest();
  const [history, setHistory] = useState(() => startHistory(initial)), form = history.present;
  const signup = Boolean(newsletter);
  const [tab, setTab] = useState<Tab>(initialTab ?? (initial.settings.landing === "preview" ? "preview" : "build"));
  const [selected, setSelected] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [save, setSave] = useState<Save>("saved"), [live, setLive] = useState("");
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(strip(initial))), rev = useRef(revision);
  const dirty = useMemo(() => JSON.stringify(strip(form)) !== savedJson, [form, savedJson]);
  // Edits wait a moment before they are sent; until they have been saved the form shows Saving and leaving asks first.
  const shown: Save = save === "saved" && dirty ? "saving" : save;
  const { destination, setDestination, leave } = useUnsavedChangesGuard(shown !== "saved");
  const issues = useMemo(() => formIssues(form), [form]);
  const [publication, setPublication] = useState<Publication | null>(initialPublication), [pending, setPending] = useState(unpublishedChanges);
  const [available, setAvailable] = useState(hostedAvailable), [dialog, setDialog] = useState<"publish" | "unpublish" | null>(null);
  const [slug, setSlug] = useState(""), [acting, setActing] = useState(false), [actionError, setActionError] = useState("");
  const published = publication?.state === "published";
  const mobile = useIsMobile(), [moreOpen, setMoreOpen] = useState(false);

  const change = useCallback((fn: (f: FormDefinition) => FormDefinition, key?: string) => { setSave((current) => current === "rejected" ? "saved" : current); setHistory((h) => commit(h, fn(h.present), Date.now(), key ?? null)); }, []);
  const changeSettings = useCallback((fn: (s: FormSettings) => FormSettings, key?: string) => change((f) => ({ ...f, settings: fn(f.settings) }), key), [change]);

  const publicationRef = useRef(publication);
  useEffect(() => { publicationRef.current = publication; }, [publication]);

  const saved = useRef(savedJson);
  const formRef = useRef(form);
  useLayoutEffect(() => { formRef.current = form; }, [form]);
  /** Saves sent with no answer since the last acknowledged one. */
  const sent = useRef<string[]>([]);
  /** The stored form is what `body` asked for, read the way the server reads it. */
  const holds = (stored: FormDefinition, body: string) => {
    // `body` carries no revision or time; they are taken from the stored form, which the schema needs and the comparison leaves out.
    const asked = formDefinitionSchema.safeParse({ ...JSON.parse(body) as object, revision: stored.revision, updatedAt: stored.updatedAt });
    // A sign-up form's consent words are written by the server, so both sides get the same ones before they are compared.
    return asked.success && sameJson(strip(stampNewsletterForm(stored, "")), strip(stampNewsletterForm(asked.data, "")));
  };
  const persist = async (definition: FormDefinition): Promise<AutosaveResult> => {
    const body = JSON.stringify(strip(definition));
    // Taken back to what is stored: nothing is left to send, and a failure to send it no longer matters.
    if (body === saved.current && !sent.current.length) { setSave((current) => current === "error" ? "saved" : current); return true; }
    if (save === "conflict" || save === "rejected") return false;
    setSave("saving");
    const url = `/api/workspaces/${tenantId}/crm/forms/${formId}`;
    /** What `text` holds is now stored at `revision`, whether the save said so itself or the stored form showed it. */
    function acknowledged(revision: number, text: string) {
      sent.current = []; rev.current = revision; saved.current = text; setSavedJson(text); setSave("saved"); if (publicationRef.current?.state === "published") setPending(true);
    }
    const result = await request<{ revision: number }>(url, { method: "PUT", body: { definition, revision: rev.current } });
    if (result.ok) { acknowledged(result.data.revision, body); return true; }
    if (unanswered(result.status)) sent.current.push(body);
    if (result.status === 409) {
      const own = await ownSave(sent.current, async () => { const read = await request<{ definition: FormDefinition }>(url, { method: "GET" }); return read.ok ? read.data.definition : null; }, holds);
      // Ours after all: then anything newer is sent on top of it.
      if (own) { acknowledged(own.stored.revision, own.body); return body === own.body || persist(definition); }
    }
    if (result.status === 400 && result.details?.reason === "too_large") setSave("rejected"); else setSave(result.status === 409 ? "conflict" : "error");
    return result.status === 0 ? "retry" : false;
  };
  const canAutosave = save !== "conflict" && save !== "rejected";
  const { schedule, flush, cancel } = useAutosave(() => persist(form), AUTOSAVE_MS, canAutosave);
  const askLeave = useSaveThenLeave(destination, flush, () => JSON.stringify(strip(formRef.current)) !== saved.current, leave);

  useEffect(() => {
    if (!canAutosave) return;
    schedule();
    return cancel;
  }, [form, canAutosave, schedule, cancel]);

  useEffect(() => {
    function keys(event: KeyboardEvent) {
      // A key press can come from the document itself (a closing menu sheet sends Escape there), which is no element.
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault(); setHistory((h) => event.shiftKey ? redo(h) : undo(h));
    }
    window.addEventListener("keydown", keys); return () => window.removeEventListener("keydown", keys);
  }, []);

  const unavailable = () => notify.info(t("bar.unavailable"));
  const publicPath = (slug: string) => signup ? signupPath(slug) : `/f/${slug}`;
  const address = publication ? `${origin}${publicPath(publication.slug)}` : "";
  const readyToPublish = shown === "saved" && issues.length === 0 && !acting;
  function openDialog(kind: "publish" | "unpublish") {
    if (!available) { unavailable(); return; }
    setActionError(""); setSlug(publication?.slug ?? suggestSlug(form.title)); setDialog(kind);
  }
  async function transition(action: "publish" | "retire") {
    setActing(true); setActionError("");
    const result = await request<Publication>(`/api/workspaces/${tenantId}/crm/forms/${formId}/publication`, { method: "POST", body: action === "publish" ? { action, slug, revision: rev.current } : { action } });
    setActing(false);
    if (result.ok) {
      setPublication(result.data); setPending(false); setDialog(null);
      notify.success(action === "publish" ? tb("publishedToast") : tb("unpublishedToast"));
      return;
    }
    if (result.status === 404) { setAvailable(false); setDialog(null); unavailable(); return; }
    const reason = result.details?.reason;
    setActionError(reason === "invalid_media" ? (result.error || t("publish.failed")) : reason === "slug_taken" ? t("publish.slugTaken") : reason === "stale" ? t("errors.conflict") : reason === "invalid_slug" ? t("publish.slugInvalid") : reason === "invalid_definition" || reason === "invalid_notice" || reason === "invalid_owner" ? t("publish.invalid") : t("publish.failed"));
  }
  // Tracks IDs uploaded or picked in this session before autosave completes so Settings and both previews stay in sync.
  const [sessionMediaIds, setSessionMediaIds] = useState<Record<string, true>>({});
  const rememberMedia = (fileId: string) => setSessionMediaIds((current) => ({ ...current, [fileId]: true }));
  const mediaUrl = (kind: "cover" | "logo", fileId?: string | null) => !fileId ? null
    : sessionMediaIds[fileId] ? `/api/workspaces/${tenantId}/files/${fileId}/picture`
      : `/api/workspaces/${tenantId}/crm/forms/${formId}/media/${kind}?f=${encodeURIComponent(fileId)}`;
  async function copyLink() {
    try { await navigator.clipboard.writeText(address); notify.success(tb("copied")); } catch { notify.error(t("publish.copyFailed")); }
  }
  async function duplicate() {
    if (duplicating) return;
    setDuplicating(true);
    try {
      const hasUnsaved = JSON.stringify(strip(formRef.current)) !== saved.current;
      if (hasUnsaved || shown === "saving") {
        const savedOk = await flush();
        if (!savedOk || JSON.stringify(strip(formRef.current)) !== saved.current) {
          notify.error(t("errors.saveFailed"));
          return;
        }
      }
      const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/crm/forms/${formId}/duplicate`, { method: "POST" });
      if (!result.ok) { notify.error(result.error); return; }
      router.push(`/workspaces/${tenantId}/crm/forms/${result.data.id}`);
    } finally {
      setDuplicating(false);
    }
  }
  const stateLabel = published ? (pending ? tb("publishedChanges") : tb("published")) : publication ? tb("retired") : tb("draft");
  const destinationChange = (value: string) => change((f) => ({ ...f, destination: destinationOf(value) }));
  const status = shown === "saving" ? tb("saving") : shown === "saved" ? tb("saved") : shown === "conflict" ? tb("conflictShort") : tb("saveFailed");

  const views = signup ? ["build", "settings", "preview", "share", "signups"] as const : ["build", "settings", "preview"] as const;
  const viewIcons = { build: Pencil, settings: SlidersHorizontal, preview: Eye, share: Share2, signups: Users };
  const StatusIcon = shown === "saving" ? Loader2 : shown === "saved" ? Check : CircleAlert;
  // A form that keeps the starting text shows here the line a visitor reads; typing makes it the ministry's own.
  const shownEnd = form.endBody === defaultEnd ? (ministryName ? th("hasAnswers", { ministry: ministryName }) : th("weHaveAnswers")) : form.endBody;
  const endFields = <div className="space-y-4" data-end-page>
    <Input aria-label={t("end.title")} className="h-auto min-h-12 border-0 border-b rounded-none px-0 text-3xl font-semibold shadow-none focus-visible:ring-0 md:text-3xl max-lg:bg-transparent max-lg:dark:bg-transparent" value={form.endTitle} maxLength={formLimits.title} onChange={(e) => change((f) => ({ ...f, endTitle: e.target.value }), "end-title")} />
    <Textarea aria-label={t("end.body")} rows={4} className="min-h-0 resize-none border-0 border-b rounded-none px-0 shadow-none focus-visible:ring-0 max-lg:bg-transparent max-lg:dark:bg-transparent" value={shownEnd} maxLength={formLimits.description} onChange={(e) => change((f) => ({ ...f, endBody: e.target.value }), "end-body")} />
    <Button type="button" variant="outline" className="min-h-11" onClick={() => change((f) => ({ ...f, endBody: `${shownEnd}${shownEnd && !shownEnd.endsWith(" ") ? " " : ""}{name}` }))}>{t("end.insertName")}</Button>
  </div>;
  // Shared actions inside the ••• menu on both phone and computer.
  const moreMenuItems = <>
    {!signup && <DropdownMenuItem asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/crm/forms/${formId}/answers`} prefetch={false} data-form-answers-link=""><Inbox aria-hidden="true" />{tb("responses", { count: responseCount })}</Link></DropdownMenuItem>}
    <DropdownMenuItem className="min-h-11" disabled={!history.past.length} onSelect={() => setHistory(undo)}><Undo2 aria-hidden="true" />{tb("undo")}</DropdownMenuItem>
    <DropdownMenuItem className="min-h-11" disabled={!history.future.length} onSelect={() => setHistory(redo)}><Redo2 aria-hidden="true" />{tb("redo")}</DropdownMenuItem>
    {!signup && <DropdownMenuItem className="min-h-11" data-form-favorite="" onSelect={() => favorite(formId)}><Star className={starred ? "fill-primary text-primary" : undefined} aria-hidden="true" />{starred ? t("row.unfavorite", { title: form.title }) : t("row.favorite", { title: form.title })}</DropdownMenuItem>}
    {!signup && <DropdownMenuItem className="min-h-11" data-form-duplicate="" disabled={duplicating} onSelect={() => void duplicate()}><Copy aria-hidden="true" />{t("row.duplicate")}</DropdownMenuItem>}
  </>;

  return <div className="min-w-0 space-y-4" data-crm-form-editor>
    {/* The page's name for screen readers; the phone top bar holds Saved, Publish and More (with Undo and Redo inside) without a duplicate header. */}
    <h1 className="sr-only" data-phone-untitled="">{form.title}</h1>
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <nav aria-label={t("breadcrumb")} className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground phone-page:hidden">
        <Link href={signup ? `/workspaces/${tenantId}/newsletter/forms` : `/workspaces/${tenantId}/crm/forms`} className="inline-flex min-h-11 items-center hover:underline">{signup ? t("newsletter.breadcrumb") : t("forms")}</Link><ChevronRight className="size-4" aria-hidden="true" /><span className="truncate font-medium text-foreground">{form.title}</span></nav>
      <div className="flex items-center gap-1">
        <NextStep tenantId={tenantId} actions={canAddTask ? [{ label: "followUpTask", kind: "reminder", what: next("what.followUp", { name: form.title }) }] : []} className="me-2" />
        <span role="status" className={cn("me-2 inline-flex items-center gap-1 text-xs", shown === "error" || shown === "conflict" ? "text-destructive" : "text-muted-foreground")} data-save-status={shown}>
          {shown === "saving" ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : shown === "saved" ? <Check className="size-3" aria-hidden="true" /> : null}{status}</span>
      </div>
    </header>
    {/* Phones (founder, 1 Jan): Back, Saved, Publish, then More (with Undo, Redo, responses, favorite, duplicate, open, copy link, unpublish) on the far right with clear spacing. */}
    <ShellHeaderPortal><div className="ms-auto flex shrink-0 items-center gap-2 lg:hidden" data-form-phone-bar="">
      {mobile && <span role="status" className={cn("inline-flex shrink-0 items-center justify-center px-1 text-xs", shown === "error" || shown === "conflict" ? "text-destructive" : "text-muted-foreground")} data-phone-save-status={shown}>
        {shown !== "saved" && <StatusIcon className={cn("size-4", shown === "saving" && "animate-spin")} aria-hidden="true" />}<span className={shown === "saved" ? "max-[359px]:sr-only" : "sr-only"}>{status}</span></span>}
      {!available ? <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full px-4" aria-disabled="true" onClick={unavailable} data-publish-phone="">{tb("publish")}</Button>
        : (!published || pending) ? <Button type="button" className="min-h-11 shrink-0 rounded-full px-4 max-[359px]:px-2.5 max-[359px]:text-xs" disabled={!readyToPublish} onClick={() => openDialog("publish")} data-publish-phone="">{published ? tb("republish") : tb("publish")}</Button>
        // With the Draft label gone, the live and unchanged state shows here; it opens More.
        : mobile && <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full px-4" onClick={() => setMoreOpen(true)} data-published-phone="">{tb("published")}</Button>}
      <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}><DropdownMenuTrigger asChild><PhoneRoundButton label={tb("more")} data-form-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {moreMenuItems}
          {canAddTask && <NextStepItems actions={[{ label: "followUpTask", kind: "reminder", what: next("what.followUp", { name: form.title }) }]} onPick={setStepping} />}
          {published && available ? <DropdownMenuItem asChild className="min-h-11"><a href={publicPath(publication?.slug ?? "")} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{tb("open")}</a></DropdownMenuItem>
            : <DropdownMenuItem className="min-h-11" onSelect={unavailable}><ExternalLink aria-hidden="true" />{tb("open")}</DropdownMenuItem>}
          <DropdownMenuItem className="min-h-11" disabled={!published || !available} onSelect={() => void copyLink()}><Copy aria-hidden="true" />{tb("copyLink")}</DropdownMenuItem>
          {published && <DropdownMenuItem className="min-h-11" disabled={acting} onSelect={() => openDialog("unpublish")}><Upload aria-hidden="true" className="rotate-180" />{tb("unpublish")}</DropdownMenuItem>}
          {pinned !== undefined && <DropdownMenuItem className="min-h-11" data-pin-home="" disabled={pin.busy} onSelect={pin.toggle}>{pin.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pin.label}</DropdownMenuItem>}
        </DropdownMenuContent></DropdownMenu>
    </div></ShellHeaderPortal>
    {stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />}
    {save === "conflict" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("errors.conflict")}<Button type="button" variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("errors.reload")}</Button></AlertDescription></Alert>}
    {save === "rejected" && <Alert variant="destructive" role="alert"><AlertDescription>{t("errors.tooLarge")}</AlertDescription></Alert>}
    <SignInAgainLine>{save === "error" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("errors.saveFailed")}<Button type="button" variant="outline" className="min-h-11" onClick={() => void flush()}>{t("errors.retry")}</Button></AlertDescription></Alert>}</SignInAgainLine>

    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-4">
    {/* The outer strip is the page's own colour, edge to edge and from under the header, so nothing scrolls past beside the rounded bar (founder, 1 Jan).
        It lies below the header (z-10), which keeps the panel's rounded corners on top. */}
    <div className="sticky top-0 z-10 -mx-4 -mt-4 bg-background px-4 pt-4 lg:hidden" data-form-views-cover="">
      {/* The three views stand plainly on the page, with a thin line under them and no card around them (founder, 2 Jan). */}
      <div className="border-b pb-2" data-form-views="">
        <PillRow id="form-views" label={tb("views")} dock={false} scroll={false} className="w-fit max-w-full" items={views.map((value) => ({ id: value, label: tb(value), icon: viewIcons[value], active: tab === value, onSelect: () => setTab(value) }))} />
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 max-lg:hidden">
      {/* The count is plain text, so it and the state do not read as two options to choose between. */}
      {signup ? <span className="text-sm text-muted-foreground" data-responses>{tb("signupCount", { count: newsletter!.counts.total })}</span>
        : tab !== "build" && <Link href={`/workspaces/${tenantId}/crm/forms/${formId}/answers`} prefetch={false} className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground hover:underline" data-responses>{tb("responses", { count: responseCount })}</Link>}
      {(publication !== null || tab !== "build") && <Badge variant={published ? "default" : "secondary"} className="h-6 px-2.5 text-xs font-normal" data-publication-state={publication?.state ?? "draft"}>{stateLabel}</Badge>}
      <TabsList className="order-last w-full sm:order-none sm:w-auto" aria-label={tb("views")}>{views.map((value) => <TabsTrigger key={value} value={value} className="flex-1 sm:flex-none sm:px-5">{tb(value)}</TabsTrigger>)}</TabsList>
      <div className="flex items-center gap-2 phone-page:hidden">
        {published && available
          ? <Button asChild variant="ghost" size="icon" className="size-11"><a href={publicPath(publication?.slug ?? "")} target="_blank" rel="noopener noreferrer" aria-label={tb("open")} data-open-form><ExternalLink aria-hidden="true" /></a></Button>
          : <Button type="button" variant="ghost" size="icon" className="size-11" aria-disabled="true" aria-label={tb("open")} onClick={unavailable}><ExternalLink aria-hidden="true" /></Button>}
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" className="min-h-11">{tb("copy")}<ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" disabled={!published || !available} onSelect={() => void copyLink()}>{tb("copyLink")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        {published && <Button type="button" variant="outline" className="min-h-11" disabled={acting} onClick={() => openDialog("unpublish")} data-unpublish>{tb("unpublish")}</Button>}
        {!available ? <Button type="button" variant="outline" className="min-h-11" aria-disabled="true" onClick={unavailable} data-publish>{tb("publish")}</Button>
          : (!published || pending) && <Button type="button" className="min-h-11" disabled={!readyToPublish} onClick={() => openDialog("publish")} data-publish>{published ? tb("republish") : tb("publish")}</Button>}
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tb("more")} data-form-more-desktop=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {moreMenuItems}
            {pinned !== undefined && <DropdownMenuItem className="min-h-11" data-pin-home="" disabled={pin.busy} onSelect={pin.toggle}>{pin.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pin.label}</DropdownMenuItem>}
          </DropdownMenuContent></DropdownMenu>
      </div>
    </div>

    <TabsContent value="build" className="min-w-0 space-y-4">
      <BuildCanvas form={form} change={change} selected={selected} setSelected={setSelected} notify={setLive} fixed={signup} />
      {issues.length > 0 && <ul className="mx-auto flex max-w-3xl flex-wrap gap-2" aria-label={t("issues.label")}>{issues.map((issue) => <li key={issue}><Badge variant="outline">{t(`issues.${issue}`)}</Badge></li>)}</ul>}
    </TabsContent>

    <TabsContent value="settings" className="min-w-0"><div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div inert className="min-w-0 max-lg:hidden" aria-hidden="true">{newsletter ? <PublicForm form={form} ministryName={ministryName} idPrefix="settings-preview" />
        : <div className="mx-auto max-w-sm"><VisitorForm form={form} ministryName={ministryName ?? null} coverUrl={mediaUrl("cover", form.coverFileId)} logoUrl={mediaUrl("logo", form.logoFileId) ?? form.logoUrl} idPrefix="settings-preview" preview embedded /></div>}</div>
      <div className="min-w-0 space-y-3">
        <FormSettingsPanel form={form} destinations={destinations} members={members} invite={invite} onSettings={changeSettings} onDestination={destinationChange} media={newsletter ? undefined : { tenantId, mediaUrl, onRemember: rememberMedia, onChange: change }} newsletter={newsletter ? { tenantId, lists: newsletter.lists, onChange: change } : undefined} endPage={{ title: t("pages.end"), fields: endFields }} />
        <LinkedRecords tenantId={tenantId} record={{ kind: "form", id: formId }} />
      </div>
    </div></TabsContent>

    <TabsContent value="preview"><div className={cn("mx-auto w-full", newsletter ? "max-w-3xl" : "max-w-sm")} data-preview-tab>{newsletter ? <PublicForm form={form} ministryName={ministryName} idPrefix="preview" />
      : <VisitorForm form={form} ministryName={ministryName ?? null} coverUrl={mediaUrl("cover", form.coverFileId)} logoUrl={mediaUrl("logo", form.logoFileId) ?? form.logoUrl} idPrefix="preview" preview embedded />}</div></TabsContent>
    {newsletter && <>
      <TabsContent value="share"><NewsletterSharePanel tenantId={tenantId} formId={formId} title={form.title} address={address} published={published && available} pending={pending} /></TabsContent>
      <TabsContent value="signups"><NewsletterSignupsPanel tenantId={tenantId} formId={formId} initial={newsletter.counts} /></TabsContent></>}
    </Tabs>
    <p className="sr-only" role="status" aria-live="polite">{live}</p>

    <AlertDialog open={dialog !== null} onOpenChange={(open) => { if (!open && !acting) setDialog(null); }}>
      <AlertDialogContent data-publication-dialog={dialog ?? undefined}>
        <AlertDialogHeader>
          <AlertDialogTitle>{dialog === "unpublish" ? t("publish.unpublishTitle") : t("publish.title")}</AlertDialogTitle>
          <AlertDialogDescription>{dialog === "unpublish" ? t("publish.unpublishBody") : t("publish.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        {dialog === "publish" && <div className="space-y-1.5">
          <label htmlFor="form-slug" className="text-sm font-medium">{t("publish.address")}</label>
          <div className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground"><span className="shrink-0">{signup ? t("publish.signupPrefix") : t("publish.prefix")}</span>
            <Input id="form-slug" value={slug} readOnly={publication !== null} maxLength={64} autoComplete="off" spellCheck={false} className="h-11 min-w-0" aria-invalid={slug !== "" && !slugPattern.test(slug)} onChange={(event) => { setSlug(event.target.value.toLowerCase()); setActionError(""); }} /></div>
          {publication !== null && <p className="text-xs text-muted-foreground">{t("publish.addressLocked")}</p>}
        </div>}
        {actionError && <Alert variant="destructive" role="alert"><AlertDescription>{actionError}</AlertDescription></Alert>}
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={acting}>{t("publish.cancel")}</AlertDialogCancel>
          <AlertDialogAction className="min-h-11" disabled={acting || (dialog === "publish" && !slugPattern.test(slug))} onClick={(event) => { event.preventDefault(); void transition(dialog === "unpublish" ? "retire" : "publish"); }} data-confirm-publication>
            {acting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}{dialog === "unpublish" ? t("publish.unpublishConfirm") : t("publish.confirm")}</AlertDialogAction>
        </AlertDialogFooter></AlertDialogContent></AlertDialog>

    <AlertDialog open={askLeave} onOpenChange={(open) => { if (!open) setDestination(null); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t("leave.title")}</AlertDialogTitle><AlertDialogDescription>{t("leave.body")}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("leave.stay")}</AlertDialogCancel><AlertDialogAction className="min-h-11" onClick={leave}>{t("leave.leave")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

/** What autosave compares: the revision and timestamp are the server's, not the editor's. */
function strip(form: FormDefinition) { const copy: Partial<FormDefinition> = { ...form }; delete copy.revision; delete copy.updatedAt; return copy; }
