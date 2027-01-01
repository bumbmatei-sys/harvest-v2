"use client";
import { SignInAgainLine } from "@/components/sign-in-again";
import Link from "next/link";
import { NextCourseCard, NextCourseList, useNextCourse } from "@/components/catalog/next-course-card";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, Circle, CircleCheck, Ellipsis, ExternalLink, Undo2, Users } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Stepper } from "@/components/stepper";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { EditorShell } from "@/components/editor/editor-shell";
import { useEditorHosted } from "@/components/editor/editor-context";
import { StatusBadge } from "@/components/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { WizardLayout } from "@/components/wizard-layout";
import { AccessDialog, type AccessChoice } from "@/components/catalog/access-dialog";
import { AccessStats, type AccessStat } from "@/components/catalog/access-stats";
import { CatalogCoverField } from "@/components/catalog/catalog-cover-field";
import { CatalogDetailsStep } from "@/components/catalog/catalog-details-step";
import { CatalogFilePicker } from "@/components/catalog/catalog-file-picker";
import { ListInDiscover } from "@/components/discover/list-in-discover";
import { CatalogPreview } from "@/components/catalog/catalog-preview";
import { LessonListEditor } from "@/components/catalog/lesson-list-editor";
import { CatalogBuilderPhone } from "@/components/catalog/catalog-builder-phone";
import { CatalogBuilderDesktop, type CatalogDesktopProps } from "@/components/catalog/catalog-builder-desktop";
import { useFormHistory } from "@/hooks/use-form-history";
import { AuthorPanel, useItemAuthor } from "@/components/catalog/author-panel";
import { useBackLayer } from "@/hooks/use-back-layer";
import { LessonScreen } from "@/components/catalog/lesson-screen";
import { parseVideoLink } from "@/lib/lesson-video";
import { refusedLessonLink } from "@/lib/docs";
import { addLesson, canMoveLesson, maxCourseLessons, moveLesson, ordered, partKey } from "@/lib/course-structure";
import { useAutosave } from "@/components/builder/use-autosave";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ProgressSummaryCard } from "@/components/catalog/progress-summary";
import { SalesPageEditor, type SalesLanding, type SalesReview } from "@/components/catalog/sales-page-editor";
import { createSalesSaver, halfRow } from "@/components/catalog/sales-saver";
import { useSaveThenLeave } from "@/hooks/use-autosave";
import type { ProgressSummary } from "@/lib/course-progress";
import { notify } from "@/lib/toast";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useUnsavedWords } from "@/lib/unsaved-words";
import {
  addressFollowsTitle, blankForm, draftPayload, editorCoverSrc, editorSteps, formFromItem, nextAddress, newLesson, problems, publicPath, publishChecklist, sameForm, stateTone, stepOfCheck, validOutline,
  type CatalogFile, type CatalogForm, type CourseStructure, type LessonForm, type CatalogItem, type CatalogKind, type CatalogState, type EditorStepId, maxFiles, maxLessonAttachments, oversizedLesson,
} from "@/lib/catalog";
import { withFile } from "@/lib/stored-upload";
import { handFile, takeFiles, type TakeFile } from "@/components/catalog/late-files";

type Shelf = { id: string; name: string };
const never = () => () => {};
/** A course or product with no sales page yet. */
const noSales = { subscribe: never, state: () => null };
/** Where a refused first publish waits for the draft it made to open. */
const refusedKey = (id: string, person: string) => `harvest-catalog-refused:${id}:${person}`;
/** The editor's three visibilities as the access screen names them: listed is Public, unlisted is Link only, hidden is Community members (shown on the shelves chosen). */
const choiceOf = (visibility: CatalogForm["visibility"]): Exclude<AccessChoice, "draft"> => (visibility === "listed" ? "public" : visibility === "unlisted" ? "unlisted" : "community");
const visibilityOf = { public: "listed", unlisted: "unlisted", community: "hidden" } as const;
const contentProblems: readonly string[] = ["lessonTitle", "videoLink", "label", "outline", "lessonLength"];
type Saved = { id: string; version: number };
type Moved = { id: string; version: number; state: CatalogState };

/**
 * Create and edit one free course or download in the shared EditorShell: Details, Lessons or Files, Access, Publish. The form is the whole draft; Save
 * sends it with the expected version (a stale version is "changed elsewhere, reload"), and Publish saves first. Creating the draft opens the editor for it.
 * Owners and admins edit; everyone else reads. Free only: there is no price, checkout or coupon. The server decides everything; this only guides.
 */
export function CatalogEditor({ viewer, tenantId, kind, initial, communities, files: initialFiles, host, writable, everPublished = false, progress = null, sales = null, memberCounts = {}, shareLink = "", fromCommunity }: {
  /** The person the page was drawn for: what this browser keeps is kept under their id. */ viewer: string;
  /** Opened from a community's Classroom and Products step: Back returns there. */
  fromCommunity?: string;
  /** The course was published at some time: learners may have progress in it. */ everPublished?: boolean;
  tenantId: string; kind: CatalogKind; initial: CatalogItem | null; communities: Shelf[]; files: CatalogFile[]; host: string; writable: boolean;
  /** The Sales page step (landing, reviews and the ready images for the photo); owners and admins of a saved item. */
  sales?: { landing: SalesLanding; reviews: SalesReview[]; images: { id: string; name: string }[] } | null;
  /** Owners and admins of a course: aggregate learner progress, counts only. */ progress?: ProgressSummary | null;
  /** The published page's shareable address, built on the server (the address is fixed once published). */ shareLink?: string;
  /** Active members per community for the access screen; a count of 1 to 4 arrives as null (withheld). */ memberCounts?: Record<string, number | null>;
}) {
  const t = useTranslations("Catalog.editor"), shared = useTranslations("Catalog"), request = useRequest(), router = useRouter(), hosted = useEditorHosted();
  const [item, setItem] = useState(initial), [files, setFiles] = useState(initialFiles);
  // The sales page's words and saving live here: its drawer comes and goes.
  const [salesSaver] = useState(() => {
    if (!sales || !initial) return null;
    const url = `/api/workspaces/${tenantId}/catalog/${initial.id}/landing`;
    return createSalesSaver(sales.landing, { person: viewer, tenant: tenantId, item: initial.id, live: initial.state === "published" }, { send: (body, keepalive) => request<{ version: number }>(url, { method: "PUT", body, keepalive }),
      read: async () => { const read = await request<{ landing: SalesLanding }>(url, { method: "GET" }); return read.ok ? read.data.landing : null; } });
  });
  const [form, setForm] = useState<CatalogForm>(() => (initial ? formFromItem(initial) : blankForm()));
  const [saved, setSaved] = useState<CatalogForm>(() => (initial ? formFromItem(initial) : blankForm()));
  const [shelves, setShelves] = useState<string[]>(initial?.communityIds ?? []);
  const [step, setStep] = useState<EditorStepId>("details");
  const nextCourse = useNextCourse(tenantId, kind === "course" && writable && item ? item.id : null);
  const [follows, setFollows] = useState(() => (initial ? addressFollowsTitle(initial) : true));
  const [busy, setBusy] = useState(false), [error, setError] = useState(() => (initial && typeof window !== "undefined" ? window.sessionStorage.getItem(refusedKey(initial.id, viewer)) ?? "" : "")), [notice, setNotice] = useState(""), [conflict, setConflict] = useState(false), [attempted, setAttempted] = useState(false);
  const [archiving, setArchiving] = useState(false), [shelfBusy, setShelfBusy] = useState<string | null>(null), [accessOpen, setAccessOpen] = useState(false);
  const dirty = !sameForm(form, saved);
  const salesState = useSyncExternalStore(salesSaver?.subscribe ?? noSales.subscribe, salesSaver?.state ?? noSales.state, salesSaver?.state ?? noSales.state);
  const salesLive = item?.state === "published";
  useEffect(() => { salesSaver?.setLive(salesLive); }, [salesSaver, salesLive]);
  // Another tab of the same person shares the place unpublished words are kept.
  useEffect(() => {
    if (!salesSaver) return;
    window.addEventListener("storage", salesSaver.check); return () => window.removeEventListener("storage", salesSaver.check);
  }, [salesSaver]);
  const salesHalf = salesState?.fields.landing.faq.some(halfRow) ?? false, salesChanged = salesHalf || (salesState !== null && salesState.edits !== salesState.saved);
  // A live page's unpublished words wait on the device, so nothing is lost by leaving; only words it could not keep count as at risk.
  const salesDirty = salesChanged && (!salesLive || Boolean(salesState?.onlyHere));
  // Words that did not get through (or cannot be sent as they are) are only on this screen.
  const salesLost = salesLive ? salesDirty : salesHalf || Boolean(salesState?.failure && salesDirty);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || salesDirty);
  useUnsavedWords(dirty || salesDirty);
  const state: CatalogState = item?.state ?? "draft", editable = writable && state !== "archived";
  // A saved course or product on a phone is edited in the shared builder, which saves as you go (drafts only; a published one is changed after Unpublish, as before).
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  // Someone who may only read gets the same page with its fields locked. An archived one an owner may still act on keeps the step editor.
  const readable = editable || (!writable && item !== null);
  const phone = useMediaQuery("(max-width: 1023.98px)"), desktop = !phone && readable, builder = desktop || (phone && (item !== null || editable));
  const author = useItemAuthor(tenantId, writable && initial ? initial.id : null);
  // A new course made with a first lesson opens on it.
  const asked = useSearchParams(), [openLesson, setOpenLesson] = useState<string | null>(() => (asked.get("lesson") ? form.lessons[0]?.key ?? null : null));
  // The line kept without a person in its name is dropped unread.
  useEffect(() => { if (initial) for (const name of [refusedKey(initial.id, viewer), `harvest-catalog-refused:${initial.id}`]) window.sessionStorage.removeItem(name); }, [initial, viewer]);
  // The address forgets it once read, so a reload or a shared link shows the course.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("lesson")) return;
    url.searchParams.delete("lesson");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  // The device's Back closes the open lesson (the app-wide back layers).
  useBackLayer({ open: openLesson !== null, onOpenChange: (open) => { if (!open) setOpenLesson(null); } });
  // The cover saves by its own route and moves the version too: the two never run together, and both read the newest one here.
  const [coverBusy, setCoverBusy] = useState(false), version = useRef(initial?.version ?? 0);
  useEffect(() => { version.current = Math.max(version.current, item?.version ?? 0); }, [item?.version]);
  // Phones: a lesson with no title yet is saved as "Lesson 5", so it never holds back the rest of the course.
  const lessonName = form.labels.lesson.trim() || shared("structure.defaults.lesson");
  const titled = (value: CatalogForm): CatalogForm => (builder && kind === "course"
    ? { ...value, lessons: value.lessons.map((lesson, at) => (lesson.title.trim() ? lesson : { ...lesson, title: `${lessonName} ${at + 1}`.slice(0, 120) })) } : value);
  // Read at the moment of saving: a save asked for right after an autosave must send the ids and the version that autosave just got.
  const formRef = useRef(form), savedRef = useRef(saved);
  useEffect(() => { formRef.current = form; }, [form]);
  useEffect(() => { savedRef.current = saved; }, [saved]);
  // A lesson, section or level that was removed and saved, then brought back with Undo, is new again: its old id is gone.
  const revived = (value: CatalogForm): CatalogForm => {
    const kept = <T extends { id?: string }>(rows: T[], stored: { id?: string }[]): T[] => { const ids = new Set(stored.map((row) => row.id)); return rows.map((row) => (row.id && !ids.has(row.id) ? { ...row, id: undefined } : row)); };
    return { ...value, lessons: kept(value.lessons, savedRef.current.lessons), sections: kept(value.sections, savedRef.current.sections), levels: kept(value.levels, savedRef.current.levels) };
  };
  // A course that was ever published or has learners loses their progress with a lesson: removing asks first, and nothing else deletes one.
  // Remembered for the whole visit: published and taken back to draft a moment ago still counts.
  const [publishedOnce, setPublishedOnce] = useState(everPublished || state === "published");
  if (state === "published" && !publishedOnce) setPublishedOnce(true);
  const guarded = kind === "course" && (publishedOnce || (progress !== null && progress.enrolled !== 0));
  const [removing, setRemoving] = useState<{ key: string; then: () => void } | null>(null), agreed = useRef(new Set<string>());
  const unagreed = (value: CatalogForm) => { if (!guarded) return false; const here = new Set(value.lessons.map((lesson) => lesson.id)); return savedRef.current.lessons.some((lesson) => lesson.id && !here.has(lesson.id) && !agreed.current.has(lesson.id)); };
  /** Removes now for a course nobody can have progress in; otherwise asks and runs `then` after a yes. */
  function askRemove(key: string, then: () => void) {
    const lesson = formRef.current.lessons.find((row) => row.key === key);
    if (!guarded || !lesson?.id) { then(); return; }
    setRemoving({ key, then });
  }
  const autosave = useAutosave({ value: form, dirty, enabled: builder && state === "draft" && editable && !busy && !coverBusy && !conflict && removing === null && problems(kind, titled(form)).length === 0, save: async (value) => {
    if (!item || unagreed(value)) return false;
    const sent = revived(value);
    const result = await request<Saved>(`/api/workspaces/${tenantId}/catalog/${item.id}`, { method: "PUT", body: { version: version.current, draft: draftPayload(kind, titled(sent)) } });
    if (!result.ok) { fail(result); return false; }
    version.current = result.data.version;
    setItem((current) => current && { ...current, title: sent.title.trim(), slug: sent.slug, summary: sent.summary.trim(), visibility: sent.visibility, version: result.data.version });
    // New lessons, sections and levels get the ids the server gave them, matched by their place, so the next save updates them instead of adding again.
    let kept = sent;
    const ids = new Map<string, string>();
    if (kind === "course" && [...sent.lessons, ...sent.sections, ...sent.levels].some((row) => !row.id)) {
      const fresh = await request<CatalogItem>(`/api/workspaces/${tenantId}/catalog/${item.id}`, { method: "GET" });
      if (!fresh.ok) { fail(fresh); return false; }
      const synced = formFromItem(fresh.data);
      for (const part of ["lessons", "sections", "levels"] as const) sent[part].forEach((row, at) => { const id = synced[part][at]?.id; if (!row.id && id) ids.set(row.key, id); });
    }
    const withIds = (current: CatalogForm): CatalogForm => ({ ...current,
      lessons: current.lessons.map((row) => (ids.has(row.key) ? { ...row, id: ids.get(row.key) } : row)),
      sections: current.sections.map((row) => (ids.has(row.key) ? { ...row, id: ids.get(row.key) } : row)),
      levels: current.levels.map((row) => (ids.has(row.key) ? { ...row, id: ids.get(row.key) } : row)) });
    kept = withIds(sent);
    formRef.current = withIds(formRef.current); savedRef.current = kept;
    if (ids.size) setForm(withIds);
    setSaved(kept); setError("");
    return true;
  } });
  // A lesson too long to store stops every save of the course, so it is named wherever the person is in it.
  const long = useMemo(() => (kind === "course" ? oversizedLesson(form.lessons) : undefined), [kind, form.lessons]);
  const tooLong = long ? long.title.trim() || `${lessonName} ${form.lessons.indexOf(long) + 1}` : null;
  useEffect(() => {
    if (!tooLong || !editable) return;
    notify.error(t("problems.lessonLength", { lesson: tooLong }), { id: "lesson-length", duration: Infinity });
    return () => { notify.dismiss("lesson-length"); };
  }, [tooLong, editable, t]);
  const found = problems(kind, titled(form)), checklist = useMemo(() => publishChecklist(kind, form, files), [kind, form, files]);
  const origin = communities.find((row) => row.id === fromCommunity);
  const listLabel = origin?.name ?? shared(kind === "course" ? "coursesTitle" : "productsTitle");
  const listHref = origin ? `/workspaces/${tenantId}/communities/${origin.id}/edit?step=products` : `/workspaces/${tenantId}/${kind === "course" ? "courses" : "products"}`, endpoint = `/api/workspaces/${tenantId}/catalog`;
  const set = <K extends keyof CatalogForm>(key: K, value: CatalogForm[K]) => { setNotice(""); setForm((current) => ({ ...current, [key]: value })); };
  // An upload can end after its window has closed, after another one, or after this screen has gone: it is added to the list as it is then, handed to the
  // screen the new item opened on, or said to be in Files.
  const open = useRef(true), movedTo = useRef<string | null>(null), files_ = useTranslations("Catalog.files");
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const kept = useCallback((name: string) => () => notify.success(files_("savedToFiles", { name })), [files_]);
  const addFile = useCallback((id: string, name: string, replacing: string | null = null) => {
    if (movedTo.current) { handFile(movedTo.current, id, name, replacing, kept(name)); return; }
    const list = formRef.current.fileIds;
    if (!open.current || (!list.includes(id) && !(replacing && list.includes(replacing)) && list.length >= maxFiles)) { kept(name)(); return; }
    setNotice(""); setForm((current) => ({ ...current, fileIds: withFile(current.fileIds, id, maxFiles, replacing) }));
  }, [kept]);
  /** A removal is undone by putting that one file back at its place; what was added meanwhile stays. */
  const putBackFile = (id: string, at: number) => {
    const list = formRef.current.fileIds;
    // The place was taken meanwhile: nothing else is pushed out, and the file is said to be in Files.
    if (!list.includes(id) && list.length >= maxFiles) { kept(files.find((file) => file.id === id)?.name ?? "")(); return; }
    setForm((current) => (current.fileIds.includes(id) ? current : { ...current, fileIds: [...current.fileIds.slice(0, at), id, ...current.fileIds.slice(at)].slice(0, maxFiles) }));
  };
  const taker = useRef<TakeFile>(() => {});
  useEffect(() => { taker.current = (fileId, name, replacing) => {
    addFile(fileId, name, replacing);
    // The file may have arrived after this screen read the list of files.
    void request<CatalogFile[]>(`/api/workspaces/${tenantId}/files?for=catalog`, { method: "GET" }).then((result) => { if (result.ok) setFiles(result.data); });
  }; });
  useEffect(() => (item?.id ? takeFiles(item.id, (...late) => taker.current(...late)) : undefined), [item?.id]);
  const label = (id: EditorStepId) => (id === "content" ? t(kind === "course" ? "steps.lessons" : "steps.files") : t(`steps.${id}`));
  const title = form.title.trim() || t(kind === "course" ? "newCourse" : "newDownload");

  function fail(result: { status: number; error: string }) {
    setConflict(result.status === 409); setError(result.error);
    if (result.status === 409 && item) void sayArchived(item.id);
  }
  /** A refused save may be because somebody archived it meanwhile: then the editor says that, not "changed". */
  async function sayArchived(id: string) {
    const fresh = await request<CatalogItem>(`/api/workspaces/${tenantId}/catalog/${id}`, { method: "GET" });
    if (!fresh.ok || fresh.data.state !== "archived") return;
    setItem((current) => current && { ...current, state: fresh.data.state });
    setError(""); setConflict(false);
  }
  /** Saves the draft: creates it (and opens its editor) or replaces it with the expected version. Returns the current item, or null on a failure. */
  async function save(asDraft?: CatalogItem, then: Record<string, string> = {}, publish = false, /** A new one was just created. */ onMade?: () => void): Promise<CatalogItem | null> {
    setAttempted(true);
    // `asDraft`: the item just taken back to draft, before the screen has caught up.
    const target = asDraft ?? item;
    const now = revived(formRef.current), found = problems(kind, titled(now));
    if (unagreed(now)) return null;
    if (found.length) { setStep(contentProblems.includes(found[0]) ? "content" : "details"); setError(t(`problems.${found[0]}`, { lesson: tooLong ?? "" })); return null; }
    if (!target) {
      const created = await request<Saved>(endpoint, { method: "POST", body: draftPayload(kind, titled(now)) });
      if (!created.ok) { fail(created); if (created.details?.reason === "address_unavailable") setStep("details"); return null; }
      onMade?.();
      // A new one published straight away: the draft first, then its state; a refusal leaves the draft, which opens and says why.
      if (publish) {
        const moved = await request<Moved>(`${endpoint}/${created.data.id}/state`, { method: "PUT", body: { version: created.data.version, state: "published" } });
        if (!moved.ok) sessionStorage.setItem(refusedKey(created.data.id, viewer), moved.error);
      }
      const query = new URLSearchParams({ ...(origin ? { community: origin.id } : {}), ...then }).toString();
      movedTo.current = created.data.id;
      setSaved(now); router.replace(`/workspaces/${tenantId}/products/${created.data.id}${query ? `?${query}` : ""}`);
      return null;
    }
    if (sameForm(now, savedRef.current)) return { ...target, version: version.current };
    const live = builder && target.state === "published";
    // A published course keeps a lesson learners can see; say so instead of the server's plain refusal.
    if (live && kind === "course" && !now.lessons.some((lesson) => lesson.published)) { setError(t("needsVisibleLesson")); return null; }
    const result = await request<Saved>(`${endpoint}/${target.id}`, { method: "PUT", body: { version: version.current, draft: draftPayload(kind, titled(now)), ...(live ? { live: true } : {}) } });
    if (!result.ok) { fail(result); if (result.details?.reason === "address_unavailable") setStep("details"); return null; }
    version.current = result.data.version;
    // Re-read so a new lesson carries the id the server gave it.
    const fresh = await request<CatalogItem>(`${endpoint}/${target.id}`, { method: "GET" });
    if (fresh.ok) {
      const synced = formFromItem(fresh.data);
      // The fields stay open while this runs: whatever was typed since the save was asked for stays, and counts as not saved yet. It only gets the new ids.
      const ids = new Map<string, string>();
      for (const part of ["lessons", "sections", "levels"] as const) now[part].forEach((row, at) => { const id = synced[part][at]?.id; if (!row.id && id) ids.set(row.key, id); });
      const withIds = (value: CatalogForm): CatalogForm => ({ ...value,
        lessons: value.lessons.map((row) => (ids.has(row.key) ? { ...row, id: ids.get(row.key) } : row)),
        sections: value.sections.map((row) => (ids.has(row.key) ? { ...row, id: ids.get(row.key) } : row)),
        levels: value.levels.map((row) => (ids.has(row.key) ? { ...row, id: ids.get(row.key) } : row)) });
      // The phone builder keeps its own keys (an open lesson stays open); the desktop editor takes the server's copy when nothing was typed meanwhile.
      const untouched = !builder && sameForm(revived(formRef.current), now), kept = untouched ? synced : withIds(now);
      formRef.current = untouched ? synced : withIds(formRef.current); savedRef.current = kept;
      setItem(fresh.data); setSaved(kept); setForm((current) => (untouched ? synced : withIds(current))); setShelves(fresh.data.communityIds ?? shelves);
      return fresh.data;
    }
    const next = { ...target, title: now.title.trim(), slug: now.slug, summary: now.summary.trim(), visibility: now.visibility, version: result.data.version };
    savedRef.current = now; setItem(next); setSaved(now);
    return next;
  }
  // Leaving saves first, like the other editors, and asks only when that cannot be done. A published course's changes go out by "Save changes" alone.
  const leaving = useRef<{ flush: () => Promise<boolean>; unsaved: () => boolean }>({ flush: async () => true, unsaved: () => false });
  async function flush() {
    // A live page goes out by "Publish changes" alone.
    if (salesSaver && !salesSaver.live() && salesSaver.dirty() && !(await salesSaver.save())) return false;
    if (salesSaver && (salesSaver.live() ? salesSaver.state().onlyHere : salesSaver.state().fields.landing.faq.some(halfRow))) return false;
    if (sameForm(formRef.current, savedRef.current)) return true;
    if (!item || item.state !== "draft" || !editable || conflict || removing !== null) return false;
    await autosave.settle();
    return (await save()) !== null;
  }
  useLayoutEffect(() => { leaving.current = { flush, unsaved: () => !sameForm(formRef.current, savedRef.current) || Boolean(salesSaver && !salesSaver.live() && salesSaver.dirty()) }; });
  const askLeave = useSaveThenLeave(destination, () => leaving.current.flush(), () => leaving.current.unsaved(), leave);
  // With the drawer closed, words that did not get through still say so, with a way to send them again.
  const salesAdrift = salesState !== null && !salesState.open && !salesState.saving && salesState.failure !== null && salesState.edits !== salesState.saved;
  useEffect(() => {
    if (!salesAdrift || !salesSaver) return;
    notify.error(t("sales.notSaved"), { id: "sales-not-saved", duration: Infinity, action: { label: t("sales.tryAgain"), onClick: () => void salesSaver.save() } });
    return () => { notify.dismiss("sales-not-saved"); };
  }, [salesAdrift, salesSaver, t]);
  async function run(action: "save" | CatalogState) {
    setBusy(true); setError(""); setNotice(""); setConflict(false);
    await autosave.settle();
    // Phones: back to draft goes first, so changes a published item could not keep are then saved as a draft.
    if (builder && action === "draft" && item?.state === "published") {
      const moved = await request<Moved>(`${endpoint}/${item.id}/state`, { method: "PUT", body: { version: version.current, state: "draft" } });
      if (moved.ok) {
        version.current = moved.data.version;
        const draft: CatalogItem = { ...item, state: "draft", version: moved.data.version };
        setItem(draft);
        await save(draft);
      } else fail(moved);
      setBusy(false);
      return;
    }
    const current = await save(undefined, {}, action === "published");
    if (current && action !== "save" && action !== current.state) {
      const moved = await request<Moved>(`${endpoint}/${current.id}/state`, { method: "PUT", body: { version: current.version, state: action } });
      if (moved.ok) { setItem({ ...current, state: moved.data.state, version: moved.data.version }); setNotice(t(`done.${action}`)); }
      else { fail(moved); setStep("publish"); }
    } else if (current) setNotice(t("saved"));
    setBusy(false);
  }
  // A live item changes who can open it through the publication route (the draft route only takes drafts); the form and the saved copy move together so nothing shows as unsaved.
  async function republish(choice: Exclude<AccessChoice, "draft">) {
    if (!item) return;
    setBusy(true); setError(""); setNotice("");
    const result = await request<{ version: number }>(`${endpoint}/${item.id}/publication`, { method: "PUT", body: { version: item.version, visibility: choice } });
    if (result.ok) {
      setItem({ ...item, visibility: visibilityOf[choice], version: result.data.version });
      setForm((current) => ({ ...current, visibility: visibilityOf[choice] })); setSaved((current) => ({ ...current, visibility: visibilityOf[choice] }));
      setNotice(t("saved"));
    } else fail(result);
    setBusy(false);
  }
  /** A new one in a builder: saved once it has a title, with its first lesson when one was asked for. */
  async function create(first?: "video" | "text") {
    if (!formRef.current.title.trim()) { setAttempted(true); setError(t("problems.title")); document.getElementById("builder-title")?.focus(); return; }
    setBusy(true); setError("");
    const before = formRef.current;
    if (first) {
      const lesson = { ...newLesson(), title: `${lessonName} 1`.slice(0, 120), ...(first === "video" ? { videoLesson: true } : {}) };
      formRef.current = { ...before, ...addLesson({ levels: before.levels, sections: before.sections, lessons: before.lessons }, lesson) };
      setForm(formRef.current);
    }
    let made = false;
    await save(undefined, first ? { lesson: "1" } : {}, false, () => { made = true; });
    // A save that was refused takes the first lesson back, so trying again does not add a second.
    if (first && !made) { formRef.current = before; setForm(before); }
    setBusy(false);
  }
  // Undo may not take away a lesson people have progress in without the usual yes.
  // Undo and redo give the writing field its text again.
  const [revision, setRevision] = useState(0);
  const history = useFormHistory(form, (next) => {
    const gone = guarded ? form.lessons.find((lesson) => lesson.id && !agreed.current.has(lesson.id) && !next.lessons.some((row) => row.key === lesson.key)) : undefined;
    if (gone) { setRemoving({ key: gone.key, then: () => { setForm(next); setRevision((value) => value + 1); } }); return false; }
    setNotice(""); setForm(next); setRevision((value) => value + 1); return true;
    // Once published, who can open it is saved the moment it is chosen: Undo must never show an older choice than the server holds.
  }, state === "draft" ? state : `${state}:${item?.visibility}`);
  function discard() { setForm(saved); setFollows(item ? addressFollowsTitle(item) : true); setNotice(""); setError(""); setConflict(false); setAttempted(false); }

  async function toggleShelf(community: Shelf, on: boolean) {
    if (!item) return;
    setShelfBusy(community.id); setError("");
    const result = await request<{ linked: boolean }>(`/api/workspaces/${tenantId}/communities/${community.id}/catalog/${item.id}`,
      on ? { method: "PUT", body: { position: 0 } } : { method: "DELETE" });
    setShelfBusy(null);
    if (!result.ok) { setError(result.error); return; }
    setShelves((current) => (on ? [...current, community.id] : current.filter((id) => id !== community.id)));
    // Linking does not change the item's version, so the editor keeps its own; a change by another admin still conflicts on the next save.
  }

  // Access figures: where it shows, and (members only) the memberships that can open it. A withheld small count is text, never a number.
  const sumOf = (ids: readonly string[]) => ids.every((id) => typeof memberCounts[id] === "number") ? ids.reduce((sum, id) => sum + (memberCounts[id] as number), 0) : null;
  const allIds = communities.map((community) => community.id), shownIds = allIds.filter((id) => shelves.includes(id));
  const accessStats: AccessStat[] = [{ id: "communities", name: t("access.statCommunities"), value: String(shownIds.length), limit: allIds.length ? String(allIds.length) : null,
    percentage: allIds.length ? (shownIds.length / allIds.length) * 100 : 0 }];
  if (form.visibility === "hidden" && allIds.length > 0) {
    const open = sumOf(shownIds), total = sumOf(allIds);
    accessStats.push({ id: "members", name: t("access.statMembers"), value: open === null ? t("access.withheld") : String(open), limit: total === null || open === null ? null : String(total),
      percentage: open !== null && total ? (open / total) * 100 : 0, ...(open === null || total === null ? { note: t("access.withheldNote") } : {}) });
  }

  const steps = editorSteps.map((id) => ({ id, label: label(id), disabled: (id === "publish" || id === "sales") && !item,
    done: id === "details" ? checklist[0].done && checklist[1].done : id === "content" ? checklist[2].done : id === "access" ? !!item || form.visibility !== saved.visibility || shelves.length > 0 : id === "sales" ? (sales?.landing.version ?? 0) > 0 : state === "published",
    attention: attempted && ((id === "details" && (found.includes("title") || found.includes("address"))) || (id === "content" && found.some((problem) => contentProblems.includes(problem)))) }));
  const sidebar = { typeLabel: shared(`kinds.${kind}`), status: { kind: state === "published" ? "live" as const : "draft" as const, label: shared(`states.${state}`) }, back: { href: listHref, label: listLabel },
    openPage: state === "published" && item ? { href: publicPath(kind, form.slug), label: t("openPage") } : undefined, dirty };
  const status = <StatusBadge tone={stateTone(state)} label={shared(`states.${state}`)} dot />;
  // Desktop keeps its header buttons; a phone gets More in the top bar (Open page, Unpublish, Archive) and Publish at the end of the last step (Harvest Mobile M8).
  const actions = editable && item && <div className="contents max-lg:hidden">
    {state === "published"
      ? <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void run("draft")}>{t("unpublish")}</Button>
      : <Button className="min-h-11" disabled={busy || !checklist.every((check) => check.done)} onClick={() => void run("published")}>{t("publish")}</Button>}
    <ConfirmDialog tone="destructive" open={archiving} onOpenChange={setArchiving} title={t("archiveTitle")} description={t("archiveBody")} cancelLabel={t("cancel")} confirmLabel={t("archive")}
      trigger={<Button variant="outline" className="min-h-11" disabled={busy}>{t("archive")}</Button>} onConfirm={async () => { await run("archived"); setArchiving(false); }} />
  </div>;
  const openPage = state === "published" && item ? publicPath(kind, form.slug) : null;
  const phoneMenu = (openPage || (editable && item)) && <ShellHeaderPortal><div className="ms-auto lg:hidden" data-catalog-phone-actions="">
    <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {openPage && <DropdownMenuItem asChild className="min-h-11"><a href={openPage} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openPage")}</a></DropdownMenuItem>}
        {editable && item && state === "published" && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => void run("draft")}><Undo2 aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
        {editable && item && <DropdownMenuItem variant="destructive" className="min-h-11" disabled={busy} onSelect={() => setArchiving(true)}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>
  </div></ShellHeaderPortal>;
  // Phone steps (form-layout21's phone rail): numbered circles above the step; WizardLayout keeps Back and Next, and the last step ends with Publish.
  const phoneSteps = <Stepper layout="rail" steps={steps} current={step} onSelect={(id) => setStep(id as EditorStepId)} label={t("stepsLabel")} />;
  const phonePublish = step === "publish" && editable && item && state !== "published"
    && <Button type="button" className="min-h-11 w-full lg:hidden" disabled={busy || !checklist.every((check) => check.done)} onClick={() => void run("published")} data-catalog-phone-publish="">{t("publish")}</Button>;
  const breadcrumb = <Breadcrumb className="max-lg:hidden"><BreadcrumbList><BreadcrumbItem><BreadcrumbLink asChild><Link href={listHref}>{listLabel}</Link></BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator />
    <BreadcrumbItem><BreadcrumbPage>{title}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>;

  const alerts = <>
    {!writable && <Alert><AlertDescription>{t("readOnly")}</AlertDescription></Alert>}
    {state === "archived" && <Alert><AlertDescription>{t("archived")}</AlertDescription></Alert>}
    <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}
      {conflict && <Button variant="outline" className="min-h-11" onClick={() => { if (dirty) setDestination(location.href); else location.reload(); }}>{t("reload")}</Button>}</AlertDescription></Alert>}</SignInAgainLine>
    {/* On the phone builder the header already says it, so nothing pushes the page down. */}
    {notice && !builder && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
  </>;
  const accessPanel = <>
        <Card><CardHeader><CardTitle><h3 className="text-base font-semibold">{t("access.title")}</h3></CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 break-words" data-access-summary=""><Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t(`access.choices.${choiceOf(form.visibility)}`)}</p>
            <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setAccessOpen(true)}>{t(editable ? "access.change" : "access.view")}</Button>
          </CardContent></Card>
        {/* The figures about communities only once one is chosen. */}
        {shownIds.length > 0 && <AccessStats stats={accessStats} ofLabel={(limit) => t("access.of", { limit })} shareLabel={(percent) => t("access.share", { percent })} />}
        <AccessDialog open={accessOpen} onOpenChange={setAccessOpen} value={choiceOf(form.visibility)} canDraft={editable && state === "published"} disabled={!editable}
          communities={communities.map((community) => ({ ...community, members: memberCounts[community.id] }))} linked={new Set(shelves)} busy={shelfBusy}
          shelvesReady={state === "published" && !!item} linkReady={state === "published" && !!item && form.visibility !== "hidden"} link={shareLink}
          onToggle={(community, on) => void toggleShelf(community, on)}
          onApply={(choice) => { if (choice === "draft") void run("draft"); else if (state === "published" && item) void republish(choice); else set("visibility", visibilityOf[choice]); }} />
  </>;
  const salesPanel = item && sales && salesSaver ? <SalesPageEditor tenantId={tenantId} itemId={item.id} saver={salesSaver} auto={builder && !salesLive} live={salesLive} reviews={sales.reviews} images={sales.images} disabled={!editable}
    pdfIds={kind === "download" ? saved.fileIds.filter((id) => files.find((file) => file.id === id)?.mime === "application/pdf") : []} />
    : <Alert><AlertDescription>{t("sales.needsItem")}</AlertDescription></Alert>;

  const lessonAt = openLesson === null ? -1 : form.lessons.findIndex((lesson) => lesson.key === openLesson);
  const setStructure = (next: CourseStructure) => { setNotice(""); setForm((current) => ({ ...current, ...next })); };
  const addLessonFile = useCallback((key: string, id: string, name: string) => {
    const list = formRef.current.lessons.find((lesson) => lesson.key === key)?.attachmentFileIds;
    // The lesson was removed or is full, or this screen has gone: the file is in Files.
    if (!open.current || movedTo.current || !list || (!list.includes(id) && list.length >= maxLessonAttachments)) { kept(name)(); return; }
    setNotice(""); setForm((current) => ({ ...current, lessons: current.lessons.map((lesson) => (lesson.key === key ? { ...lesson, attachmentFileIds: withFile(lesson.attachmentFileIds, id, maxLessonAttachments) } : lesson)) }));
  }, [kept]);
  const patchLesson = (key: string, change: Partial<LessonForm>) => { setNotice(""); setForm((current) => ({ ...current, lessons: current.lessons.map((lesson) => (lesson.key === key ? { ...lesson, ...change } : lesson)) })); };
  // Nothing is "saved" until something was: an untouched new one says it is a draft, and someone who only reads saves nothing.
  const saveNote = autosave.saving || busy || salesState?.saving ? t("saving") : dirty || salesDirty ? shared("builder.notSaved") : salesLive && salesChanged ? t("sales.notPublished") : item && editable ? shared("builder.saved") : "";
  // A published item has no draft beside it: its changes are saved by the button.
  const saveChanges = state === "published" && dirty && editable ? () => void run("save") : null;
  const removedLesson = removing ? form.lessons.find((row) => row.key === removing.key) : null;
  // People who finished it (1 to 4 is withheld and reads "a few"); shown only as a count.
  const finished = progress?.lessons.find((row) => row.id === removedLesson?.id)?.completed;
  const removeDialog = <ConfirmDialog tone="destructive" open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }} title={shared("remove.title")}
    description={finished === null ? shared("remove.few") : finished ? shared("remove.count", { count: finished }) : shared("remove.none")}
    cancelLabel={t("cancel")} confirmLabel={shared("remove.confirm")}
    otherLabel={removedLesson?.published ? shared("remove.hide") : undefined} onOther={() => { if (removedLesson) setStructure({ levels: form.levels, sections: form.sections, lessons: form.lessons.map((row) => (row.key === removedLesson.key ? { ...row, published: false } : row)) }); setRemoving(null); }}
    onConfirm={() => { if (removedLesson?.id) agreed.current.add(removedLesson.id); removing?.then(); setRemoving(null); }} />;
  // Undo puts back that one lesson only; edits made since it was removed stay.
  const restoreLesson = (lesson: LessonForm, at: number) => setForm((current) => (current.lessons.some((row) => row.key === lesson.key) ? current
    : { ...current, ...ordered({ levels: current.levels, sections: current.sections, lessons: [...current.lessons.slice(0, at), lesson, ...current.lessons.slice(at)] }) }));
  // The preview names whoever the public page would: the chosen author while they may be shown, else the ministry. No name while that is unknown.
  const previewBy = author.data ? author.data.authors.find((row) => row.userId === author.data!.chosen)?.name ?? host : writable && initial ? null : host;

  // What both builder layouts are given; the computer's preview and the phone's library are added where each is used.
  const builderProps: CatalogDesktopProps = {
      kind,
      readerOnly: !writable,
      tenantId,
      askRemove: guarded ? askRemove : undefined,
      restoreLesson,
      // Someone who only reads has no list of authors to choose from: the ministry's name stands, with no sales page to open.
      author: writable ? <AuthorPanel author={author} ministry={host} editable={editable} /> : <p className="text-sm">{host}</p>,
      authorRow: (() => {
        if (!writable) return { name: host, line: shared("author.ministry"), userId: null };
        // Until the choice is known no name is shown: a wrong one would be worse than none.
        if (!author.data) return { name: shared(author.failed ? "author.loadFailed" : "author.loading"), line: shared("author.author"), userId: null, loading: !author.failed };
        const chosen = author.data.authors.find((row) => row.userId === author.data!.chosen); return chosen ? { name: chosen.name, line: chosen.line || shared("author.author"), userId: chosen.userId } : { name: host, line: shared("author.ministry"), userId: null };
      })(),
      setStructure,
      onOpenLesson: setOpenLesson,
      structure: kind === "course" ? <LessonListEditor onAddFile={addLessonFile} structureOnly value={form} onChange={setStructure} onLabels={(next) => set("labels", next)} disabled={!editable} problems={attempted} tenantId={tenantId} files={files} onFiles={setFiles} /> : undefined,
      nextCourse: item && nextCourse.data?.choices.length ? <NextCourseList next={nextCourse} /> : undefined,
      linked: kind === "course" && item ? <LinkedRecords tenantId={tenantId} record={{ kind: "course", id: item.id }} holdSpace /> : undefined,
      progress: kind === "course" && progress && state === "published" ? <ProgressSummaryCard summary={progress} bare /> : undefined,
      item,
      form,
      files,
      editable,
      dirty,
      savedNote: saveNote,
      busy,
      backHref: listHref,
      status,
      alerts,
      accessLabel: item ? t(`access.short.${choiceOf(form.visibility)}`) : shared("states.draft"),
      shareLink,
      problems: [
        ...checklist.filter((check) => !check.done).map((check) => ({ key: check.id, text: t(`checks.${check.id}`), ...(stepOfCheck(check.id) === "details" ? { section: "details" }
          : check.id === "lessons" && form.lessons.length ? { row: form.lessons[0].key } : { add: true }) })),
        ...(kind === "course" ? form.lessons.flatMap((lesson, at) => [
          ...(lesson.videoUrl.trim() && !parseVideoLink(lesson.videoUrl) ? [{ key: `video-${lesson.key}`, text: `${lessonName} ${at + 1}: ${shared("lessons.videoInvalid")}`, row: lesson.key }] : []),
          ...(refusedLessonLink(lesson.body) === null ? [] : [{ key: `link-${lesson.key}`, text: `${lessonName} ${at + 1}: ${shared("lessons.linkRefused", { link: refusedLessonLink(lesson.body)!.slice(0, 120) })}`, row: lesson.key }]),
          ...(validOutline(lesson.outline) ? [] : [{ key: `outline-${lesson.key}`, text: `${lessonName} ${at + 1}: ${shared("lessons.outlineInvalid")}`, row: lesson.key }]),
        ]) : []),
        ...(long ? [{ key: "length", text: t("problems.lessonLength", { lesson: tooLong! }), row: long.key }] : []),
        ...(found.includes("label") ? [{ key: "label", text: t("problems.label"), section: "structure" }] : []),
      ],
      set, addFile, putBackFile,
      onTitle: (value) => { set("title", value); if (follows && state === "draft") set("slug", nextAddress(form.slug, value, true)); },
      onAddress: (value) => { setFollows(false); set("slug", value); },
      onFiles: setFiles,
      settle: autosave.settle,
      onCoverBusy: setCoverBusy,
      version: () => version.current,
      onCover: (coverFileId, next) => { version.current = next; setItem((current) => current && { ...current, coverFileId, version: next }); },
      onSave: () => void run("save"),
      onPublish: () => void run("published"),
      onUnpublish: () => void run("draft"),
      onArchive: () => setArchiving(true),
      access: accessPanel,
      sales: writable ? salesPanel : null, salesUnsaved: salesLost, onSalesDiscard: salesSaver?.discard,
      discover: item && <ListInDiscover key={`${state}:${item.visibility}`} tenantId={tenantId} type={kind === "course" ? "course" : "product"} id={item.id} canEdit={editable} />,
      by: previewBy, onCreate: (first?: "video" | "text") => void create(first), history, salesWritten: (salesSaver?.stored().version ?? 0) > 0,
  };
  // A course has one builder on a phone and another on a computer: neither is drawn before the screen's size is known, so no tap lands on the wrong one.
  if (!hydrated && readable) return <div aria-busy="true" data-builder-loading="" className="space-y-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (builder && lessonAt >= 0) {
    const lesson = form.lessons[lessonAt], structure = { levels: form.levels, sections: form.sections, lessons: form.lessons };
    const screen = (frame?: React.ComponentProps<typeof LessonScreen>["frame"]) => <><LessonScreen frame={frame} revision={revision} key={lesson.key} tenantId={tenantId} lesson={lesson} number={lessonAt + 1} word={form.labels.lesson.trim() || shared("structure.defaults.lesson")} video={lesson.videoUrl.trim() !== "" || lesson.videoLesson === true}
        disabled={!editable} savedNote={saveNote} onSaveChanges={saveChanges} saveBusy={busy} files={files} onFiles={setFiles} alerts={alerts}
        patch={(change) => patchLesson(lesson.key, change)} onAddFile={addLessonFile} onBack={() => setOpenLesson(null)}
        canUp={canMoveLesson(structure, lesson.key, -1)} canDown={canMoveLesson(structure, lesson.key, 1)} onMove={(by) => setStructure(moveLesson(structure, lesson.key, by))}
        onDuplicate={() => {
          if (form.lessons.length >= maxCourseLessons) return;
          const copy = { ...lesson, id: undefined, key: partKey("lesson"), title: lesson.title ? shared("lessonScreen.copy", { title: lesson.title }).slice(0, 120) : "", published: false };
          const next = addLesson(structure, copy, lesson.section), lessons = next.lessons.filter((row) => row.key !== copy.key);
          lessons.splice(lessons.findIndex((row) => row.key === lesson.key) + 1, 0, next.lessons.find((row) => row.key === copy.key)!);
          setStructure(ordered({ ...next, lessons })); setOpenLesson(copy.key);
        }}
        onRemove={() => { setStructure({ ...structure, lessons: structure.lessons.filter((row) => row.key !== lesson.key) }); setOpenLesson(null); return () => restoreLesson(lesson, lessonAt); }}
        askRemove={guarded && lesson.id ? () => setRemoving({ key: lesson.key, then: () => { setStructure({ ...structure, lessons: structure.lessons.filter((row) => row.key !== lesson.key) }); setOpenLesson(null); } }) : null} />
      {removeDialog}
      <ConfirmDialog keepFirst tone="neutral" open={askLeave} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} /></>;
    if (!desktop) return screen();
    return screen((parts) => <CatalogBuilderDesktop {...builderProps} open={{ ...parts, key: lesson.key, onBack: () => setOpenLesson(null) }} />);
  }

  if (desktop) return <>
    {removeDialog}
    <CatalogBuilderDesktop {...builderProps}
      library={<CatalogFilePicker tenantId={tenantId} value={form.fileIds} onChange={(next) => set("fileIds", next)} onAdd={addFile} files={files} onFiles={setFiles} disabled={!editable} />} />
    <ConfirmDialog tone="destructive" open={archiving} onOpenChange={setArchiving} title={t("archiveTitle")} description={t("archiveBody")} cancelLabel={t("cancel")} confirmLabel={t("archive")}
      onConfirm={async () => { await run("archived"); setArchiving(false); }} />
    <ConfirmDialog keepFirst tone="neutral" open={askLeave} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </>;

  if (builder) return <>
    {removeDialog}
    <CatalogBuilderPhone {...builderProps}
      library={<CatalogFilePicker tenantId={tenantId} value={form.fileIds} onChange={(next) => set("fileIds", next)} onAdd={addFile} files={files} onFiles={setFiles} disabled={!editable} />}
      preview={<CatalogPreview kind={kind} title={form.title} summary={form.summary} slug={form.slug} by={previewBy} coverSrc={item?.coverFileId && writable ? editorCoverSrc(tenantId, item.id, item.coverFileId) : null} />} />
    <ConfirmDialog tone="destructive" open={archiving} onOpenChange={setArchiving} title={t("archiveTitle")} description={t("archiveBody")} cancelLabel={t("cancel")} confirmLabel={t("archive")}
      onConfirm={async () => { await run("archived"); setArchiving(false); }} />
    <ConfirmDialog keepFirst tone="neutral" open={askLeave} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </>;

  return <EditorShell breadcrumb={breadcrumb} title={title} status={status} actions={actions} steps={steps} current={step} onStep={(id) => setStep(id as EditorStepId)}
    stepsLabel={t("stepsLabel")} previewLabel={t("preview")} sidebar={sidebar} phoneSteps={phoneSteps} preview={<CatalogPreview kind={kind} title={form.title} summary={form.summary} slug={form.slug} by={previewBy}
      coverSrc={item?.coverFileId && writable ? editorCoverSrc(tenantId, item.id, item.coverFileId) : null} />}>
    {phoneMenu}
    {alerts}
    <WizardLayout steps={steps} current={step} onStepChange={(id) => setStep(id as EditorStepId)} stepsLabel={t("stepsLabel")} stepper={false} focusOnStepChange={hosted}>
      {step === "details" && <CatalogDetailsStep kind={kind} title={form.title} slug={form.slug} summary={form.summary} editable={editable} addressLocked={state === "published"}
        invalid={{ title: attempted && found.includes("title"), address: attempted && found.includes("address") }}
        onTitle={(value) => { set("title", value); if (follows && state === "draft") set("slug", nextAddress(form.slug, value, true)); }}
        onAddress={(value) => { setFollows(false); set("slug", value); }} onSummary={(value) => set("summary", value)}
        cover={writable && <CatalogCoverField tenantId={tenantId} itemId={item?.id ?? null} coverFileId={item?.coverFileId ?? null} version={item?.version ?? 0} files={files} onFiles={setFiles}
          disabled={!editable} onSaved={({ coverFileId, version }) => { setNotice(""); setError(""); setItem((current) => current && { ...current, coverFileId, version }); }} />}
        status={status} access={t(`access.choices.${choiceOf(form.visibility)}`)} onAccess={() => setStep("access")} />}
      {step === "details" && item && writable && <Card><CardHeader><CardTitle><h3 className="text-base font-semibold">{shared("builder.author")}</h3></CardTitle></CardHeader>
        <CardContent><AuthorPanel author={author} ministry={host} editable={editable} /></CardContent></Card>}
      {step === "details" && kind === "course" && item && writable && <NextCourseCard next={nextCourse} />}
      {step === "details" && kind === "course" && item && <LinkedRecords tenantId={tenantId} record={{ kind: "course", id: item.id }} />}
      {step === "content" && (kind === "course"
        ? <LessonListEditor onAddFile={addLessonFile} askRemove={guarded ? askRemove : undefined} value={form} onChange={(next) => { setNotice(""); setForm((current) => ({ ...current, ...next })); }} onLabels={(next) => set("labels", next)}
          disabled={!editable} problems={attempted} tenantId={tenantId} files={files} onFiles={setFiles} />
        : <CatalogFilePicker tenantId={tenantId} value={form.fileIds} onChange={(next) => set("fileIds", next)} onAdd={addFile} files={files} onFiles={setFiles} disabled={!editable} />)}
      {step === "access" && accessPanel}
      {step === "sales" && salesPanel}
      {step === "publish" && <ul className="space-y-2" aria-label={t("checklist")}>
        {checklist.map((check) => <li key={check.id} className="flex min-h-11 flex-wrap items-center gap-3 rounded-md border px-3">
          {check.done ? <CircleCheck className="size-4 text-success" aria-hidden="true" /> : <Circle className="size-4 text-muted-foreground" aria-hidden="true" />}
          <span className="flex-1">{t(`checks.${check.id}`)}</span><span className="sr-only">{t(check.done ? "checkDone" : "checkOpen")}</span>
          {!check.done && <Button type="button" variant="outline" size="sm" className="min-h-11 lg:min-h-8" onClick={() => setStep(stepOfCheck(check.id))}>{t("goToStep", { step: label(stepOfCheck(check.id)) })}</Button>}</li>)}
      </ul>}
      {/* Nobody can have progressed before the course is open to join. */}
      {step === "publish" && progress && state === "published" && <ProgressSummaryCard summary={progress} />}
      {step === "publish" && item && <ListInDiscover key={`${state}:${item.visibility}`} tenantId={tenantId} type={kind === "course" ? "course" : "product"} id={item.id} canEdit={editable} />}
    </WizardLayout>
    {phonePublish}
    {editable && <StickySaveBar guard={false} dirty={dirty || !item} busy={busy} onSave={() => void run("save")} onDiscard={discard} saveLabel={t(item ? "saveDraft" : "createDraft")} savingLabel={t("saving")} />}
    <ConfirmDialog keepFirst tone="neutral" open={askLeave} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
    {removeDialog}
  </EditorShell>;
}
