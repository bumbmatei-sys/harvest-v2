/** Derived from Shadcn UI Kit item form-layout11 (premium), registry retrieved 2026-12-06, approved 2026-12-06 (Courses and products: cover, attachments, resources). Local changes: docs/ui-sources.md. */
/* eslint-disable @next/next/no-img-element -- the cover comes from the editor's own private cover route; not optimisable */
"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { useUploadSentence } from "@/components/catalog/use-upload-sentence";
import { uploadCatalogFile, type StoredUploadOutcome, type UploadStage } from "@/lib/stored-upload";
import { useRequest } from "@/hooks/use-request";
import { coverAccept, coverMaxMb } from "@/lib/event-cover";
import { notify } from "@/lib/toast";
import { editorCoverSrc, type CatalogFile } from "@/lib/catalog";

export type CoverSaved = { coverFileId: string | null; version: number };

/**
 * The cover image of a course or download, on the Details step. An upload goes to the ministry's private files (the shared file service and its check), then
 * the item's publication route makes it the cover at once with the version the editor holds (any state but archived), so it is not part of Save. The
 * preview reads the editor's own cover route; the public pages read the published item's.
 */
export function CatalogCoverField({ tenantId, itemId, coverFileId, version, files, onSaved, onFiles, disabled }: {
  tenantId: string; itemId: string | null; coverFileId: string | null; version: number; files: CatalogFile[];
  onSaved: (saved: CoverSaved) => void; onFiles: (files: CatalogFile[]) => void; disabled: boolean;
}) {
  const t = useTranslations("Catalog.cover"), request = useRequest();
  const [coverError, setCoverError] = useState<string | null>(null), [again, setAgain] = useState<(() => Promise<StoredUploadOutcome>) | null>(null);
  const sentence = useUploadSentence(true), common = useTranslations("Uploads");
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<UploadStage>(""), [progress, setProgress] = useState(0), [saving, setSaving] = useState(false), [failed, setFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null), open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const busy = stage !== "" || saving, locked = disabled || !itemId || busy;
  const name = files.find((file) => file.id === coverFileId)?.name ?? t("current");

  async function save(next: string | null) {
    if (!itemId) return false;
    setSaving(true);
    const result = await request<{ version: number; coverFileId: string | null }>(`/api/workspaces/${tenantId}/catalog/${itemId}/publication`,
      { method: "PUT", body: { version, coverFileId: next } });
    setSaving(false);
    // Left meanwhile: a cover that could not be set is still said.
    if (!result.ok) { if (open.current) setCoverError(result.error); else notify.error(result.error); return false; }
    setFailed(false); onSaved({ coverFileId: result.data.coverFileId, version: result.data.version });
    return true;
  }
  async function settle(work: Promise<StoredUploadOutcome>) {
    setCoverError(null); setAgain(null);
    const outcome = await work;
    const list = await request<CatalogFile[]>(`/api/workspaces/${tenantId}/files?for=catalog`, { method: "GET" });
    if (list.ok) onFiles(list.data);
    if (!outcome.ok) {
      if (!open.current) { notify.error(sentence(outcome)); return; }
      setCoverError(sentence(outcome)); setAgain(() => outcome.again ?? null); return;
    }
    await save(outcome.id);
  }
  async function pickFile(file: File | undefined) {
    // The same file can be chosen again after a refusal.
    if (fileRef.current) fileRef.current.value = "";
    if (!file || locked) return;
    await settle(uploadCatalogFile(request, tenantId, file, { publicPicture: true, onStage: setStage, onProgress: setProgress }));
  }
  async function clearCover() {
    setCoverError(null); setAgain(null);
    await save(null);
  }

  return (
    <Field data-invalid={coverError ? true : undefined} data-catalog-cover="">
      <FieldLabel htmlFor="catalog-cover">{t("label")}</FieldLabel>
      <Input
        ref={fileRef}
        id="catalog-cover"
        type="file"
        accept={coverAccept}
        className="hidden"
        disabled={locked}
        onChange={(event) => void pickFile(event.target.files?.[0])}
      />
      {coverFileId && itemId && !failed ? (
        <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-lg border">
          <img
            src={editorCoverSrc(tenantId, itemId, coverFileId)}
            alt={t("previewAlt")}
            className="size-full object-cover"
            data-cover-preview=""
            onError={() => setFailed(true)}
          />
          <div className="bg-background/90 absolute inset-x-2 bottom-2 flex items-center gap-1 rounded-md border p-1 pl-2 backdrop-blur">
            <span className="min-w-0 flex-1 truncate text-xs font-medium">
              {name}
            </span>
            {!disabled && <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 lg:size-7"
                aria-label={t("replace")}
                disabled={locked}
                onClick={() => fileRef.current?.click()}
              >
                {stage ? <Spinner decorative size="sm" /> : <RefreshCwIcon />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 lg:size-7"
                aria-label={t("remove")}
                disabled={locked}
                onClick={() => void clearCover()}
              >
                <Trash2Icon />
              </Button>
            </>}
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={locked}
          onClick={() => fileRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void pickFile(event.dataTransfer.files?.[0]);
          }}
          className={cn(
            "aspect-video h-auto w-full max-w-md flex-col gap-1 border-dashed font-normal whitespace-normal max-md:aspect-auto max-md:py-6",
            dragging && "border-primary bg-muted/50",
            coverError && "border-destructive",
          )}
        >
          {stage ? <Spinner decorative size="sm" /> : <ImagePlusIcon className="text-muted-foreground" />}
          <span>
            <span className="block text-sm">
              {itemId ? t("drop") : t("saveFirst")}
            </span>
            <span className="text-muted-foreground block text-xs text-balance">
              {t("hint", { size: coverMaxMb })}
            </span>
          </span>
        </Button>
      )}
      {stage && <div role="status" className="max-w-md space-y-2"><p className="text-sm text-muted-foreground">{t(`phase.${stage}`)}</p>
        {stage === "uploading" && <Progress value={progress} aria-label={t("phase.uploading")} />}</div>}
      {coverError && <FieldError>{coverError}</FieldError>}
      {again && <Button type="button" variant="outline" className="min-h-11 w-fit" disabled={locked} onClick={() => void settle(again())}>{common("tryAgain")}</Button>}
    </Field>
  );
}
