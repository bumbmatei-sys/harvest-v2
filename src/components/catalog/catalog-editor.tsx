"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
import { AuthorPanel, useItemAuthor } from "@/components/catalog/author-panel";
import { LessonScreen } from "@/components/catalog/lesson-screen";
import { addLesson, canMoveLesson, maxCourseLessons, moveLesson, ordered } from "@/lib/course-structure";
import { useAutosave } from "@/components/builder/use-autosave";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ProgressSummaryCard } from "@/components/catalog/progress-summary";
import { SalesPageEditor, type SalesLanding, type SalesReview } from "@/components/catalog/sales-page-editor";
import type { ProgressSummary } from "@/lib/course-progress";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import {
  addressFollowsTitle, blankForm, draftPayload, editorCoverSrc, editorSteps, formFromItem, nextAddress, problems, publicPath, publishChecklist, sameForm, stateTone, stepOfCheck,
  type CatalogFile, type CatalogForm, type CourseStructure, type LessonForm, type CatalogItem, type CatalogKind, type CatalogState, type EditorStepId,
} from "@/lib/catalog";

type Shelf = { id: string; name: string };
/** The editor's three visibilities as the access screen names them: listed is Public, unlisted is Link only, hidden is Community members (shown on the shelves chosen). */
const choiceOf = (visibility: CatalogForm["visibility"]): Exclude<AccessChoice, "draft"> => (visibility === "listed" ? "public" : visibility === "unlisted" ? "unlisted" : "community");
const visibilityOf = { public: "listed", unlisted: "unlisted", community: "hidden" } as const;
const contentProblems: readonly string[] = ["lessonTitle", "videoLink", "label", "outline"];
type Saved = { id: string; version: number };
type Moved = { id: string; version: number; state: CatalogState };

/**
 * Create and edit one free course or download in the shared EditorShell: Details, Lessons or Files, Access, Publish. The form is the whole draft; Save
 * sends it with the expected version (a stale version is "changed elsewhere, reload"), and Publish saves first. Creating the draft opens the editor for it.
 * Owners and admins edit; everyone else reads. Free only: there is no price, checkout or coupon. The server decides everything; this only guides.
 */
export function CatalogEditor({ tenantId, kind, initial, communities, files: initialFiles, host, writable, progress = null, sales = null, memberCounts = {}, shareLink = "" }: {
  tenantId: string; kind: CatalogKind; initial: CatalogItem | null; communities: Shelf[]; files: CatalogFile[]; host: string; writable: boolean;
  /** The Sales page step (landing, reviews and the ready images for the photo); owners and admins of a saved item. */
  sales?: { landing: SalesLanding; reviews: SalesReview[]; images: { id: string; name: string }[] } | null;
  /** Owners and admins of a course: aggregate learner progress, counts only. */ progress?: ProgressSummary | null;
  /** The published page's shareable address, built on the server (the address is fixed once published). */ shareLink?: string;
  /** Active members per community for the access screen; a count of 1 to 4 arrives as null (withheld). */ memberCounts?: Record<string, number | null>;
}) {
  const t = useTranslations("Catalog.editor"), shared = useTranslations("Catalog"), request = useRequest(), router = useRouter(), hosted = useEditorHosted();
  const [item, setItem] = useState(initial), [files, setFiles] = useState(initialFiles);
  const [form, setForm] = useState<CatalogForm>(() => (initial ? formFromItem(initial) : blankForm()));
  const [saved, setSaved] = useState<CatalogForm>(() => (initial ? formFromItem(initial) : blankForm()));
  const [shelves, setShelves] = useState<string[]>(initial?.communityIds ?? []);
  const [step, setStep] = useState<EditorStepId>("details");
  const [follows, setFollows] = useState(() => (initial ? addressFollowsTitle(initial) : true));
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [conflict, setConflict] = useState(false), [attempted, setAttempted] = useState(false);
  const [archiving, setArchiving] = useState(false), [shelfBusy, setShelfBusy] = useState<string | null>(null), [accessOpen, setAccessOpen] = useState(false);
  const dirty = !sameForm(form, saved);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy);
  const state: CatalogState = item?.state ?? "draft", editable = writable && state !== "archived";
  // A saved course or product on a phone is edited in the shared builder, which saves as you go (drafts only; a published one is changed after Unpublish, as before).
  const phone = useMediaQuery("(max-width: 1023.98px)"), builder = phone && item !== null;
  const author = useItemAuthor(tenantId, writable && initial ? initial.id : null);
  const [openLesson, setOpenLesson] = useState<string | null>(null), [videoLessons, setVideoLessons] = useState<ReadonlySet<string>>(() => new Set());
  // The cover saves by its own route and moves the version too: the two never run together, and both read the newest one here.
  const [coverBusy, setCoverBusy] = useState(false), version = useRef(initial?.version ?? 0);
  useEffect(() => { version.current = Math.max(version.current, item?.version ?? 0); }, [item?.version]);
  const autosave = useAutosave({ value: form, dirty, enabled: builder && state === "draft" && editable && !busy && !coverBusy && !conflict && problems(kind, form).length === 0, save: async (sent) => {
    if (!item) return false;
    const result = await request<Saved>(`/api/workspaces/${tenantId}/catalog/${item.id}`, { method: "PUT", body: { version: version.current, draft: draftPayload(kind, sent) } });
    if (!result.ok) { fail(result); return false; }
    version.current = result.data.version;
    setItem((current) => current && { ...current, title: sent.title.trim(), slug: sent.slug, summary: sent.summary.trim(), visibility: sent.visibility, version: result.data.version });
    // New lessons, sections and levels get the ids the server gave them, matched by their place, so the next save updates them instead of adding again.
    let kept = sent;
    if (kind === "course" && [...sent.lessons, ...sent.sections, ...sent.levels].some((row) => !row.id)) {
      const fresh = await request<CatalogItem>(`/api/workspaces/${tenantId}/catalog/${item.id}`, { method: "GET" });
      if (!fresh.ok) { fail(fresh); return false; }
      const synced = formFromItem(fresh.data);
      const ids = new Map<string, string>();
      for (const part of ["lessons", "sections", "levels"] as const) sent[part].forEach((row, at) => { const id = synced[part][at]?.id; if (!row.id && id) ids.set(row.key, id); });
      const withIds = (value: CatalogForm): CatalogForm => ({ ...value,
        lessons: value.lessons.map((row) => (row.id || !ids.has(row.key) ? row : { ...row, id: ids.get(row.key) })),
        sections: value.sections.map((row) => (row.id || !ids.has(row.key) ? row : { ...row, id: ids.get(row.key) })),
        levels: value.levels.map((row) => (row.id || !ids.has(row.key) ? row : { ...row, id: ids.get(row.key) })) });
      kept = withIds(sent);
      setForm(withIds);
    }
    setSaved(kept); setError("");
    return true;
  } });
  const found = problems(kind, form), checklist = useMemo(() => publishChecklist(kind, form, files), [kind, form, files]);
  const listLabel = shared(kind === "course" ? "coursesTitle" : "productsTitle");
  const listHref = `/workspaces/${tenantId}/${kind === "course" ? "courses" : "products"}`, endpoint = `/api/workspaces/${tenantId}/catalog`;
  const set = <K extends keyof CatalogForm>(key: K, value: CatalogForm[K]) => { setNotice(""); setForm((current) => ({ ...current, [key]: value })); };
  const label = (id: EditorStepId) => (id === "content" ? t(kind === "course" ? "steps.lessons" : "steps.files") : t(`steps.${id}`));
  const title = form.title.trim() || t(kind === "course" ? "newCourse" : "newDownload");

  function fail(result: { status: number; error: string }) { setConflict(result.status === 409); setError(result.error); }
  /** Saves the draft: creates it (and opens its editor) or replaces it with the expected version. Returns the current item, or null on a failure. */
  async function save(): Promise<CatalogItem | null> {
    setAttempted(true);
    if (found.length) { setStep(contentProblems.includes(found[0]) ? "content" : "details"); setError(t(`problems.${found[0]}`)); return null; }
    if (!item) {
      const created = await request<Saved>(endpoint, { method: "POST", body: draftPayload(kind, form) });
      if (!created.ok) { fail(created); if (created.details?.reason === "address_unavailable") setStep("details"); return null; }
      setSaved(form); router.replace(`/workspaces/${tenantId}/products/${created.data.id}`);
      return null;
    }
    if (!dirty) return item;
    const result = await request<Saved>(`${endpoint}/${item.id}`, { method: "PUT", body: { version: item.version, draft: draftPayload(kind, form) } });
    if (!result.ok) { fail(result); if (result.details?.reason === "address_unavailable") setStep("details"); return null; }
    // Re-read so a new lesson carries the id the server gave it.
    const fresh = await request<CatalogItem>(`${endpoint}/${item.id}`, { method: "GET" });
    if (fresh.ok) {
      const synced = formFromItem(fresh.data);
      setItem(fresh.data); setSaved(synced); setForm(synced); setShelves(fresh.data.communityIds ?? shelves);
      return fresh.data;
    }
    const next = { ...item, title: form.title.trim(), slug: form.slug, summary: form.summary.trim(), visibility: form.visibility, version: result.data.version };
    setItem(next); setSaved(form);
    return next;
  }
  async function run(action: "save" | CatalogState) {
    setBusy(true); setError(""); setNotice(""); setConflict(false);
    await autosave.settle();
    const current = await save();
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
    {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}
      {conflict && <Button variant="outline" className="min-h-11" onClick={() => { if (dirty) setDestination(location.href); else location.reload(); }}>{t("reload")}</Button>}</AlertDescription></Alert>}
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
  </>;
  const accessPanel = <>
        <AccessStats stats={accessStats} ofLabel={(limit) => t("access.of", { limit })} shareLabel={(percent) => t("access.share", { percent })} />
        <Card><CardHeader><CardTitle><h3 className="text-base font-semibold">{t("access.title")}</h3></CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 break-words" data-access-summary=""><Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t(`access.choices.${choiceOf(form.visibility)}`)}</p>
            <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setAccessOpen(true)}>{t(editable ? "access.change" : "access.view")}</Button>
          </CardContent></Card>
        <AccessDialog open={accessOpen} onOpenChange={setAccessOpen} value={choiceOf(form.visibility)} canDraft={editable && state === "published"} disabled={!editable}
          communities={communities.map((community) => ({ ...community, members: memberCounts[community.id] }))} linked={new Set(shelves)} busy={shelfBusy}
          shelvesReady={state === "published" && !!item} linkReady={state === "published" && !!item && form.visibility !== "hidden"} link={shareLink}
          onToggle={(community, on) => void toggleShelf(community, on)}
          onApply={(choice) => { if (choice === "draft") void run("draft"); else if (state === "published" && item) void republish(choice); else set("visibility", visibilityOf[choice]); }} />
  </>;
  const salesPanel = item && sales ? <SalesPageEditor tenantId={tenantId} itemId={item.id} initial={sales.landing} reviews={sales.reviews} images={sales.images} disabled={!editable} />
    : <Alert><AlertDescription>{t("sales.needsItem")}</AlertDescription></Alert>;

  const lessonAt = openLesson === null ? -1 : form.lessons.findIndex((lesson) => lesson.key === openLesson);
  const setStructure = (next: CourseStructure) => { setNotice(""); setForm((current) => ({ ...current, ...next })); };
  const patchLesson = (key: string, change: Partial<LessonForm>) => { setNotice(""); setForm((current) => ({ ...current, lessons: current.lessons.map((lesson) => (lesson.key === key ? { ...lesson, ...change } : lesson)) })); };
  if (builder && item && lessonAt >= 0) {
    const lesson = form.lessons[lessonAt], structure = { levels: form.levels, sections: form.sections, lessons: form.lessons };
    return <>
      <LessonScreen key={lesson.key} tenantId={tenantId} lesson={lesson} number={lessonAt + 1} word={form.labels.lesson.trim() || shared("structure.defaults.lesson")} video={lesson.videoUrl.trim() !== "" || videoLessons.has(lesson.key)}
        disabled={!editable} savedNote={autosave.saving ? t("saving") : !dirty ? shared("builder.saved") : found.includes("lessonTitle") ? t("problems.lessonTitle") : ""} files={files} onFiles={setFiles} alerts={alerts}
        patch={(change) => patchLesson(lesson.key, change)} onBack={() => setOpenLesson(null)}
        canUp={canMoveLesson(structure, lesson.key, -1)} canDown={canMoveLesson(structure, lesson.key, 1)} onMove={(by) => setStructure(moveLesson(structure, lesson.key, by))}
        onDuplicate={() => {
          if (form.lessons.length >= maxCourseLessons) return;
          const copy = { ...lesson, id: undefined, key: `${lesson.key}-copy-${form.lessons.length}`, title: lesson.title ? shared("lessonScreen.copy", { title: lesson.title }).slice(0, 120) : "", published: false };
          const next = addLesson(structure, copy, lesson.section), lessons = next.lessons.filter((row) => row.key !== copy.key);
          lessons.splice(lessons.findIndex((row) => row.key === lesson.key) + 1, 0, next.lessons.find((row) => row.key === copy.key)!);
          setStructure(ordered({ ...next, lessons })); setOpenLesson(copy.key);
        }}
        onRemove={() => { setStructure({ ...structure, lessons: structure.lessons.filter((row) => row.key !== lesson.key) }); setOpenLesson(null); return () => setStructure(structure); }} />
      <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
    </>;
  }

  if (builder && item) return <>
    <CatalogBuilderPhone kind={kind} tenantId={tenantId}
      author={<AuthorPanel author={author} ministry={host} editable={editable} />}
      authorRow={(() => { const chosen = author.data?.authors.find((row) => row.userId === author.data?.chosen); return chosen ? { name: chosen.name, line: chosen.line || shared("author.author"), userId: chosen.userId } : { name: host, line: shared("author.ministry"), userId: null }; })()}
      setStructure={setStructure} onOpenLesson={setOpenLesson} onVideoLesson={(key) => setVideoLessons((keys) => new Set(keys).add(key))}
      structure={kind === "course" ? <LessonListEditor value={form} onChange={setStructure} onLabels={(next) => set("labels", next)} disabled={!editable} problems={attempted} tenantId={tenantId} files={files} onFiles={setFiles} /> : undefined}
      linked={kind === "course" ? <LinkedRecords tenantId={tenantId} record={{ kind: "course", id: item.id }} /> : undefined}
      progress={kind === "course" && progress ? <ProgressSummaryCard summary={progress} /> : undefined} item={item} form={form} files={files} editable={editable} dirty={dirty} saving={autosave.saving} busy={busy} backHref={listHref} status={status} alerts={alerts}
      accessLabel={t(`access.short.${choiceOf(form.visibility)}`)} shareLink={shareLink}
      problems={checklist.filter((check) => !check.done).map((check) => ({ key: check.id, text: t(`checks.${check.id}`), at: stepOfCheck(check.id) === "details" ? "details" as const : "files" as const }))}
      set={set} onTitle={(value) => { set("title", value); if (follows && state === "draft") set("slug", nextAddress(form.slug, value, true)); }} onAddress={(value) => { setFollows(false); set("slug", value); }} onFiles={setFiles}
      settle={autosave.settle} onCoverBusy={setCoverBusy} version={() => version.current}
      onCover={(coverFileId, next) => { version.current = next; setItem((current) => current && { ...current, coverFileId, version: next }); }}
      onSave={() => void run("save")} onPublish={() => void run("published")} onUnpublish={() => void run("draft")} onArchive={() => setArchiving(true)}
      access={accessPanel} sales={salesPanel} discover={<ListInDiscover key={`${state}:${item.visibility}`} tenantId={tenantId} type={kind === "course" ? "course" : "product"} id={item.id} canEdit={editable} />}
      library={<CatalogFilePicker tenantId={tenantId} value={form.fileIds} onChange={(next) => set("fileIds", next)} files={files} onFiles={setFiles} disabled={!editable} />}
      preview={<CatalogPreview kind={kind} title={form.title} summary={form.summary} slug={form.slug} host={host} coverSrc={item.coverFileId && writable ? editorCoverSrc(tenantId, item.id, item.coverFileId) : null} />} />
    <ConfirmDialog tone="destructive" open={archiving} onOpenChange={setArchiving} title={t("archiveTitle")} description={t("archiveBody")} cancelLabel={t("cancel")} confirmLabel={t("archive")}
      onConfirm={async () => { await run("archived"); setArchiving(false); }} />
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </>;

  return <EditorShell breadcrumb={breadcrumb} title={title} status={status} actions={actions} steps={steps} current={step} onStep={(id) => setStep(id as EditorStepId)}
    stepsLabel={t("stepsLabel")} previewLabel={t("preview")} sidebar={sidebar} phoneSteps={phoneSteps} preview={<CatalogPreview kind={kind} title={form.title} summary={form.summary} slug={form.slug} host={host}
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
      {step === "details" && kind === "course" && item && <LinkedRecords tenantId={tenantId} record={{ kind: "course", id: item.id }} />}
      {step === "content" && (kind === "course"
        ? <LessonListEditor value={form} onChange={(next) => { setNotice(""); setForm((current) => ({ ...current, ...next })); }} onLabels={(next) => set("labels", next)}
          disabled={!editable} problems={attempted} tenantId={tenantId} files={files} onFiles={setFiles} />
        : <CatalogFilePicker tenantId={tenantId} value={form.fileIds} onChange={(next) => set("fileIds", next)} files={files} onFiles={setFiles} disabled={!editable} />)}
      {step === "access" && accessPanel}
      {step === "sales" && salesPanel}
      {step === "publish" && progress && <ProgressSummaryCard summary={progress} />}
      {step === "publish" && <ul className="space-y-2" aria-label={t("checklist")}>
        {checklist.map((check) => <li key={check.id} className="flex min-h-11 flex-wrap items-center gap-3 rounded-md border px-3">
          {check.done ? <CircleCheck className="size-4 text-success" aria-hidden="true" /> : <Circle className="size-4 text-muted-foreground" aria-hidden="true" />}
          <span className="flex-1">{t(`checks.${check.id}`)}</span><span className="sr-only">{t(check.done ? "checkDone" : "checkOpen")}</span>
          {!check.done && <Button type="button" variant="outline" size="sm" className="min-h-11 lg:min-h-8" onClick={() => setStep(stepOfCheck(check.id))}>{t("goToStep", { step: label(stepOfCheck(check.id)) })}</Button>}</li>)}
      </ul>}
      {step === "publish" && item && <ListInDiscover key={`${state}:${item.visibility}`} tenantId={tenantId} type={kind === "course" ? "course" : "product"} id={item.id} canEdit={editable} />}
    </WizardLayout>
    {phonePublish}
    {editable && <StickySaveBar guard={false} dirty={dirty || !item} busy={busy} onSave={() => void run("save")} onDiscard={discard} saveLabel={t(item ? "saveDraft" : "createDraft")} savingLabel={t("saving")} />}
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </EditorShell>;
}
