/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/create/add-product-form.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ArrowDown, ArrowUp, Ellipsis, FileText, Paperclip, Plus, Trash2, Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { useRequest } from "@/hooks/use-request";
import { FILE_MIME_TYPES, MAX_FILE_SIZE, uploadInput } from "@/lib/files";
import { PutError, putFile } from "@/lib/put-file";
import { withoutHiddenData } from "@/lib/public-picture";
import { fileSizeFormat, maxFiles, move, type CatalogFile } from "@/lib/catalog";
import type { StatusTone } from "@/lib/status-tone";

const statusTone: Record<CatalogFile["status"], StatusTone> = { ready: "success", pending: "pending", uploaded: "pending", quarantined: "danger" };
export type UploadStage = "" | "preparing" | "uploading" | "verifying";
export type UploadProblem = "type" | "rejected" | "scanning" | "failed" | "interrupted";
type Requester = ReturnType<typeof useRequest>;
/** The upload result: a stored file and its checked state, or a message key under `Catalog.files.problems`, or a server message. */
export type UploadOutcome = { ok: true; id: string; status: CatalogFile["status"] } | { ok: false; problem: UploadProblem } | { ok: false; error: string };

/**
 * Uploads one file to the ministry's private files through the shared file service: a signed slot, the transfer with progress, then the server's check.
 * Shared by the download files, the lesson files and the cover image (which passes the image types as `accept`).
 */
export async function uploadCatalogFile(request: Requester, tenantId: string, chosen: File,
  { accept = FILE_MIME_TYPES, publicPicture = false, edge, onStage, onProgress }: { accept?: readonly string[]; /** Longest side of a public picture, when smaller than the usual limit. */ edge?: number; /** A picture meant to be shown publicly: it is re-encoded on the device first. Other files are stored as they are. */ publicPicture?: boolean; onStage: (stage: UploadStage) => void; onProgress: (value: number) => void }): Promise<UploadOutcome> {
  if (!accept.includes(chosen.type) || chosen.size < 1 || chosen.size > MAX_FILE_SIZE) return { ok: false, problem: "type" };
  const base = `/api/workspaces/${tenantId}/files`;
  onStage("preparing"); onProgress(0);
  try {
    let file = chosen;
    if (publicPicture) { try { file = await withoutHiddenData(chosen, edge); } catch { return { ok: false, problem: "type" }; } }
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const checksum = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const parsed = uploadInput.safeParse({ name: file.name, mime: file.type, size: file.size, checksum, visibility: "private" });
    if (!parsed.success) return { ok: false, problem: "type" };
    const created = await request<{ file: CatalogFile; upload: { url: string; method: string; headers: Record<string, string> } }>(base, { method: "POST", body: parsed.data });
    if (!created.ok) return { ok: false, error: created.error };
    onStage("uploading");
    await putFile(file, created.data.upload, onProgress);
    onStage("verifying"); onProgress(100);
    const confirmed = await request<{ status: CatalogFile["status"] }>(`${base}/${created.data.file.id}/confirm`, { method: "POST" });
    if (!confirmed.ok) return { ok: false, error: confirmed.error };
    if (confirmed.data.status !== "ready") return { ok: false, problem: confirmed.data.status === "quarantined" ? "rejected" : "scanning" };
    return { ok: true, id: created.data.file.id, status: confirmed.data.status };
  } catch (failure) {
    return { ok: false, problem: failure instanceof PutError && failure.code === "FAILED" ? "failed" : "interrupted" };
  } finally { onStage(""); }
}

/**
 * The protected files of a download, or of one lesson. Files are the ministry's private files from the shared file service (the same scan and storage as Files): only a
 * ready file can be published, and the server hands out a short-lived address per signed-in learner. The picker lists the private files, adds one from the
 * list or from a new upload (a signed slot, then the server verifies and scans), and orders and removes the chosen ones. The chosen ids are the caller's.
 */
export function CatalogFilePicker({ tenantId, value, onChange, files, onFiles, disabled, chosenLabel, limit = maxFiles }: { tenantId: string; value: string[]; onChange: (next: string[]) => void; files: CatalogFile[]; onFiles: (files: CatalogFile[]) => void; disabled: boolean;
  /** The heading of the chosen list (default: the download's files). */ chosenLabel?: string; limit?: number }) {
  const t = useTranslations("Catalog.files"), format = useFormatter(), request = useRequest();
  const [stage, setStage] = useState<UploadStage>(""), [progress, setProgress] = useState(0), [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null), latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);
  const base = `/api/workspaces/${tenantId}/files`, byId = new Map(files.map((file) => [file.id, file]));
  const chosen = value.map((id) => byId.get(id)).filter((file): file is CatalogFile => Boolean(file));
  const available = files.filter((file) => file.visibility === "private" && (FILE_MIME_TYPES as readonly string[]).includes(file.mime) && !value.includes(file.id));
  const size = (file: CatalogFile) => format.number(...fileSizeFormat(file.size));
  const heading = chosenLabel ?? t("chosen");

  async function refresh() {
    const result = await request<CatalogFile[]>(`${base}?for=catalog`, { method: "GET" });
    if (result.ok) onFiles(result.data);
    return result.ok ? result.data : null;
  }
  async function upload(file: File) {
    setError("");
    const outcome = await uploadCatalogFile(request, tenantId, file, { onStage: setStage, onProgress: setProgress });
    if (input.current) input.current.value = "";
    if (!outcome.ok && "problem" in outcome && outcome.problem === "type") { setError(t("problems.type")); return; }
    await refresh();
    if (outcome.ok) { if (latest.current.length < limit) onChange([...latest.current, outcome.id]); }
    else setError("problem" in outcome ? t(`problems.${outcome.problem}`) : outcome.error);
  }

  const busy = stage !== "";
  return <div className="space-y-5">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {/* Nothing chosen and nothing to choose from: the library's one line says it. */}
    {(chosen.length > 0 || available.length > 0) && <section aria-labelledby="catalog-files-chosen" className="space-y-3">
      <h3 id="catalog-files-chosen" className="text-base font-semibold">{heading}</h3>
      {chosen.length === 0
        ? <EmptyState icon={Paperclip} title={t("noneChosen")} size="compact" solid />
        : <ol aria-label={heading} className="divide-y rounded-lg border bg-card">
          {chosen.map((file, index) => <li key={file.id} className="flex items-center gap-3 p-3 sm:flex-wrap">
            <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {/* The name has its own line with the size and state under it; on phones the actions are in one menu. */}
            <span className="min-w-0 flex-1"><span className="block font-medium break-words sm:truncate">{file.name}</span><span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="whitespace-nowrap">{size(file)}</span><StatusBadge tone={statusTone[file.status]} label={t(`status.${file.status}`)} dot /></span></span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="size-11 shrink-0 sm:hidden" disabled={disabled} aria-label={t("actions", { name: file.name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem className="min-h-11" disabled={index === 0} onSelect={() => onChange(move(value, index, index - 1))}><ArrowUp aria-hidden="true" />{t("moveUpShort")}</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" disabled={index === chosen.length - 1} onSelect={() => onChange(move(value, index, index + 1))}><ArrowDown aria-hidden="true" />{t("moveDownShort")}</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => onChange(value.filter((id) => id !== file.id))}><Trash2 aria-hidden="true" />{t("removeShort")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="flex items-center gap-1 max-sm:hidden">
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={disabled || index === 0} aria-label={t("moveUp", { name: file.name })} onClick={() => onChange(move(value, index, index - 1))}><ArrowUp aria-hidden="true" /></Button>
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={disabled || index === chosen.length - 1} aria-label={t("moveDown", { name: file.name })} onClick={() => onChange(move(value, index, index + 1))}><ArrowDown aria-hidden="true" /></Button>
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={disabled} aria-label={t("remove", { name: file.name })} onClick={() => onChange(value.filter((id) => id !== file.id))}><Trash2 aria-hidden="true" /></Button>
            </span>
          </li>)}
        </ol>}
    </section>}
    {!disabled && <section aria-labelledby="catalog-files-library" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="catalog-files-library" className="text-base font-semibold">{t("library")}</h3>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || value.length >= limit} onClick={() => input.current?.click()}>
          {busy ? <Spinner decorative size="sm" /> : <Upload aria-hidden="true" />}{t("upload")}</Button>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t("chooseFile")} accept={FILE_MIME_TYPES.join(",")} disabled={busy}
          onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      </div>
      {busy && <div role="status" className="space-y-2"><p className="text-sm text-muted-foreground">{t(`phase.${stage}`)}</p>{stage === "uploading" && <Progress value={progress} aria-label={t("phase.uploading")} />}</div>}
      {available.length === 0
        ? <EmptyState icon={FileText} title={t(chosen.length ? "libraryEmpty" : "noneYet")} size="compact" />
        : <ul aria-label={t("library")} className="divide-y rounded-lg border bg-card">
          {available.map((file) => <li key={file.id} className="flex flex-wrap items-center gap-3 p-3">
            <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 max-sm:basis-[calc(100%-2rem)]"><span className="block font-medium break-words sm:truncate">{file.name}</span><span className="block text-xs whitespace-nowrap text-muted-foreground">{size(file)}</span></span>
            <StatusBadge tone={statusTone[file.status]} label={t(`status.${file.status}`)} dot />
            <Button type="button" variant="outline" className="min-h-11" disabled={value.length >= limit || file.status === "quarantined"} aria-label={t("add", { name: file.name })} onClick={() => onChange([...value, file.id])}><Plus aria-hidden="true" />{t("addShort")}</Button>
          </li>)}
        </ul>}
    </section>}
  </div>;
}
