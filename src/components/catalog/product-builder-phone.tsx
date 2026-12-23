/** Harvest-owned: a PDF or other digital product on a phone, in the shared page builder (builder-phone.tsx): cover, title, short text, files as rows, the rest in drawers. No kit code; notes in docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ellipsis, ExternalLink, Eye, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, FolderOpen, Globe, Link2, Megaphone, Pencil, Save, Undo2, Upload, Users, Archive, Type, type LucideIcon } from "lucide-react";
import { BuilderPhone, type BuilderProblem, type BuilderSection } from "@/components/builder/builder-phone";
import { ImageSlot } from "@/components/image-slot";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { coverMimes } from "@/lib/forum";
import { editorCoverSrc, fileSize, maxFiles, move, publicPath, type CatalogFile, type CatalogForm, type CatalogItem } from "@/lib/catalog";
import type { PhoneTone } from "@/lib/phone-apps";

/** A file's tile: its icon and colour by what it is. */
function looks(mime: string): { icon: LucideIcon; tone: PhoneTone } {
  if (mime === "application/pdf") return { icon: FileText, tone: "rose" };
  if (mime.startsWith("audio/")) return { icon: FileAudio, tone: "violet" };
  if (mime.startsWith("video/")) return { icon: FileVideo, tone: "indigo" };
  if (mime.startsWith("image/")) return { icon: FileImage, tone: "teal" };
  if (/sheet|excel|csv/.test(mime)) return { icon: FileSpreadsheet, tone: "green" };
  if (/zip|compressed/.test(mime)) return { icon: FileArchive, tone: "gold" };
  return { icon: FileText, tone: "blue" };
}

export type ProductBuilderProps = {
  tenantId: string; item: CatalogItem; form: CatalogForm; files: CatalogFile[]; editable: boolean; dirty: boolean; saving: boolean; busy: boolean; host: string;
  backHref: string; status: React.ReactNode; alerts: React.ReactNode; accessLabel: string; problems: { key: string; text: string; at: "details" | "files" }[];
  set: <K extends keyof CatalogForm>(key: K, value: CatalogForm[K]) => void; onTitle: (title: string) => void; onAddress: (slug: string) => void; onFiles: (files: CatalogFile[]) => void;
  onCover: (coverFileId: string | null, version: number) => void;
  /** A running autosave is waited for, none starts while a cover saves, and the cover sends the newest version. */
  settle: () => Promise<void>; onCoverBusy: (busy: boolean) => void; version: () => number;
  onSave: () => void; onPublish: () => void; onUnpublish: () => void; onArchive: () => void;
  /** The bodies of the drawers the editor owns. */ access: React.ReactNode; sales: React.ReactNode; discover: React.ReactNode; library: React.ReactNode; preview: React.ReactNode;
};

export function ProductBuilderPhone(props: ProductBuilderProps) {
  const { tenantId, item, form, files, editable, dirty, saving, busy, host, set, onFiles } = props;
  const t = useTranslations("Catalog.editor"), b = useTranslations("Catalog.builder"), shared = useTranslations("Catalog"), format = useFormatter(), request = useRequest();
  const [publishing, setPublishing] = useState(false), [previewing, setPreviewing] = useState(false), [coverGone, setCoverGone] = useState(false), [uploadError, setUploadError] = useState("");
  const input = useRef<HTMLInputElement>(null), replacing = useRef<string | null>(null), previous = useRef<string | null>(null), chosen = useRef(form.fileIds);
  useEffect(() => { chosen.current = form.fileIds; }, [form.fileIds]);
  const published = item.state === "published";
  const byId = new Map(files.map((file) => [file.id, file]));
  const size = (file: CatalogFile) => { const { value, unit } = fileSize(file.size); return format.number(value, { style: "unit", unit, unitDisplay: "short" }); };

  async function refresh() {
    const list = await request<CatalogFile[]>(`/api/workspaces/${tenantId}/files?for=catalog`, { method: "GET" });
    if (list.ok) onFiles(list.data);
  }
  async function cover(next: string | null) {
    await props.settle();
    const result = await request<{ version: number; coverFileId: string | null }>(`/api/workspaces/${tenantId}/catalog/${item.id}/publication`, { method: "PUT", body: { version: props.version(), coverFileId: next } });
    if (!result.ok) return result.error;
    previous.current = item.coverFileId ?? null; setCoverGone(false);
    props.onCover(result.data.coverFileId, result.data.version);
    return null;
  }
  async function coverFile(file: File, onProgress: (percent: number) => void) {
    props.onCoverBusy(true);
    try {
      const done = await uploadCatalogFile(request, tenantId, file, { accept: coverMimes, publicPicture: true, onStage: () => undefined, onProgress });
      await refresh();
      if (!done.ok) return "problem" in done ? shared(`cover.problems.${done.problem}`, { size: 25 }) : done.error;
      return await cover(done.id);
    } finally { props.onCoverBusy(false); }
  }
  async function upload(file: File) {
    setUploadError("");
    const done = await uploadCatalogFile(request, tenantId, file, { onStage: () => undefined, onProgress: () => undefined });
    if (input.current) input.current.value = "";
    await refresh();
    if (!done.ok) { setUploadError("problem" in done ? shared(`files.problems.${done.problem}`) : done.error); return; }
    const old = replacing.current;
    replacing.current = null;
    set("fileIds", old ? chosen.current.map((id) => (id === old ? done.id : id)) : [...chosen.current, done.id].slice(0, maxFiles));
  }
  const pick = (old: string | null) => { replacing.current = old; input.current?.click(); };

  const rows = form.fileIds.map((id) => byId.get(id)).filter((file): file is CatalogFile => Boolean(file)).map((file) => ({
    id: file.id, label: file.name, summary: size(file), hidden: false, problem: file.status !== "ready", ...looks(file.mime),
  }));
  const problems: BuilderProblem[] = props.problems.map((problem) => ({ key: problem.key, text: problem.text, ...(problem.at === "details" ? { section: "details" } : { add: true }) }));

  const sections: BuilderSection[] = [
    { id: "details", title: b("details"), meta: publicPath("download", form.slug), icon: Type, tone: "blue", body: <>
      <Field><FieldLabel htmlFor="product-title">{t("fields.title")}</FieldLabel>
        <Input id="product-title" className="min-h-11" value={form.title} maxLength={120} disabled={!editable} onChange={(event) => props.onTitle(event.target.value)} /></Field>
      <Field><FieldLabel htmlFor="product-summary">{t("fields.summaryOptional")}</FieldLabel>
        <Textarea id="product-summary" rows={4} value={form.summary} maxLength={2000} disabled={!editable} onChange={(event) => set("summary", event.target.value)} /></Field>
      <Field><FieldLabel htmlFor="product-address">{t("fields.address")}</FieldLabel>
        <Input id="product-address" className="min-h-11" dir="ltr" value={form.slug} maxLength={60} readOnly={!editable || published} onChange={(event) => props.onAddress(event.target.value.toLowerCase())} />
        <p className="text-xs break-all text-muted-foreground">{host}{publicPath("download", form.slug)}</p></Field>
    </> },
    { id: "library", title: b("fromFiles"), icon: FolderOpen, tone: "gold", body: props.library },
    { id: "sales", title: t("steps.sales"), icon: Megaphone, tone: "fuchsia", body: props.sales },
    { id: "access", title: t("steps.access"), meta: props.accessLabel, icon: Users, tone: "green", body: props.access },
    ...(published ? [{ id: "discover", title: b("discover"), icon: Globe, tone: "teal" as PhoneTone, body: props.discover }] : []),
  ];

  const menu = <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52" sheetTitle={t("moreActions")}>
      {editable && <DropdownMenuItem className="min-h-11" disabled={busy || !dirty} onSelect={props.onSave}><Save aria-hidden="true" />{t("saveDraft")}</DropdownMenuItem>}
      {published && <DropdownMenuItem asChild className="min-h-11"><a href={publicPath("download", form.slug)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openPage")}</a></DropdownMenuItem>}
      {editable && published && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={props.onUnpublish}><Undo2 aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
      {editable && <DropdownMenuItem variant="destructive" className="min-h-11" disabled={busy} onSelect={props.onArchive}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>;

  return <>
    <BuilderPhone title={b("productTitle")} status={props.status} savedNote={saving ? t("saving") : dirty ? "" : t("saved")} backHref={props.backHref} menu={menu} onPreview={() => setPreviewing(true)}
      alerts={<>{props.alerts}{uploadError && <Alert variant="destructive" role="alert"><AlertDescription>{uploadError}</AlertDescription></Alert>}</>}
      header={(open) => <section className="overflow-hidden rounded-2xl border bg-card shadow-soft" aria-label={b("header")} data-builder-header="">
        <div className="p-2 pb-0"><ImageSlot shape="cover" label={b("cover")} tenantId={tenantId} disabled={!editable} url={item.coverFileId && !coverGone ? editorCoverSrc(tenantId, item.id, item.coverFileId) : null}
          onUrlFailed={() => setCoverGone(true)} onFile={coverFile} onRemove={item.coverFileId ? () => cover(null) : undefined} onUndo={() => cover(previous.current)} /></div>
        <button type="button" onClick={() => open("details")} data-builder-profile="" className="flex min-h-11 w-full flex-col items-start gap-1 px-4 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
          <span className="flex max-w-full items-center gap-2 text-lg font-semibold"><span className="break-words">{form.title || b("addTitle")}</span><Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></span>
          <span className="line-clamp-3 text-sm text-muted-foreground">{form.summary || b("addSummary")}</span>
        </button>
      </section>}
      rows={{ title: b("files"), items: rows, onClosed: () => undefined,
        fields: (id) => <>
          <p className="text-sm break-all">{byId.get(id)?.name}</p>
          {editable && <Button type="button" variant="outline" className="min-h-11" onClick={() => pick(id)}><Upload aria-hidden="true" />{b("replace")}</Button>}
        </>,
        onMove: (id, by) => { const at = chosen.current.indexOf(id); set("fileIds", move(chosen.current, at, at + by)); },
        onToggle: () => undefined,
        onRemove: (id) => { const before = chosen.current; set("fileIds", before.filter((other) => other !== id)); return () => set("fileIds", before); } }}
      add={{ label: b("addFile"), searchLabel: b("search"), suggested: [], full: form.fileIds.length >= maxFiles ? b("full", { max: maxFiles }) : undefined,
        options: [{ key: "upload", group: b("files"), name: b("upload"), icon: Upload, tone: "blue", disabled: editable ? undefined : t("readOnly"), add: () => { pick(null); return ""; } },
          { key: "link", group: b("files"), name: b("fromFiles"), icon: Link2, tone: "gold", add: () => { requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-builder-section="library"]')?.click()); return ""; } }] }}
      sections={sections}
      publish={{ label: published ? b("published") : t("publish"), title: b("publishTitle"), disabled: !editable || busy || published, open: publishing, onOpenChange: setPublishing, problems,
        body: <p className="text-sm break-all text-muted-foreground">{host}{publicPath("download", form.slug)}</p>,
        onConfirm: () => { setPublishing(false); props.onPublish(); } }} />
    <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={shared("files.chooseFile")} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    <PhoneSheet open={previewing} onOpenChange={setPreviewing}>
      <PhoneSheetContent title={t("preview")} closeLabel={b("close")} className="h-[92dvh] overflow-y-auto"><div className="flex items-center gap-2 pb-2 text-xs text-muted-foreground"><Eye aria-hidden="true" className="size-4" />{b("previewNote")}</div>{props.preview}</PhoneSheetContent>
    </PhoneSheet>
  </>;
}
