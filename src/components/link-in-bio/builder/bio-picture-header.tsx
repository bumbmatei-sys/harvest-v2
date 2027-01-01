/** Harvest-owned: the page's own header inside the phone builder. The cover and the photo are upload areas (the shared image slot); name and description open their drawer. No kit code; notes in docs/ui-sources.md. */
"use client";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { useCrmRequest } from "@/components/crm/request";
import type { CoverChange } from "@/components/events/event-cover-picker";
import { useCoverSentence } from "@/components/events/use-cover-sentence";
import { ImageSlot } from "@/components/image-slot";
import { confirmEventCover, uploadEventCover, type CoverUploadResult } from "@/lib/event-cover";
import { cn } from "@/lib/utils";
import { initialsOf } from "@/lib/public-ministry";

type Picture = { fileId: string | null; src: string | null; failed: () => void; onChange: (change: CoverChange) => void };

export function BioPictureHeader({ tenantId, endpoint, version, cover, photo, showCover, name, bio, fromProfile, onEdit, onShowCover, onBusyChange }: {
  tenantId: string; endpoint: string; version: number; cover: Picture; photo: Picture; /** The page shows a cover at all. */ showCover: boolean;
  name: string; bio: string; /** The ministry profile has this picture, so taking the page's own off goes back to it. */ fromProfile: { cover: boolean; photo: boolean }; onEdit: () => void; onShowCover: () => void; onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations("LinkInBio"), problems = useTranslations("Events.cover.problems"), sentence = useCoverSentence(), request = useCrmRequest();
  // What a failed try of a picture left to do, so "Try again" with the same picture does not send it twice.
  const held = useRef(new WeakMap<File, { resume?: string; fileId?: string }>());
  // The Undo of a removal runs later, when the page's version has moved on.
  const latest = useRef(version);
  useEffect(() => { latest.current = version; }, [version]);

  async function set(kind: "banner" | "photo", fileId: string | null) {
    const result = await request<CoverChange>(`${endpoint}/${kind}/cover`, { method: "PUT", body: { fileId, version: latest.current } });
    if (!result.ok) return result.error;
    latest.current = result.data.version;
    (kind === "banner" ? cover : photo).onChange(result.data);
    if (kind === "banner" && fileId) onShowCover();
    return null;
  }
  async function upload(kind: "banner" | "photo", file: File, onProgress: (percent: number) => void) {
    onBusyChange(true);
    try {
      const left = held.current.get(file);
      let done: CoverUploadResult = left?.fileId ? await confirmEventCover(`${endpoint}/${kind}`, left.fileId) : await uploadEventCover(`${endpoint}/${kind}`, file, { onProgress, resume: left?.resume });
      // A picture still being checked is asked about a few times; the page only takes a checked one.
      for (let tries = 0; done.ok && done.state === "scanning" && tries < 5; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        done = await confirmEventCover(`${endpoint}/${kind}`, done.fileId);
      }
      if (!done.ok) { held.current.set(file, { resume: done.resume, fileId: done.retry === "confirm" ? done.fileId : undefined }); return sentence(done); }
      if (done.state === "scanning") { held.current.set(file, { fileId: done.fileId }); return problems("scan"); }
      return await set(kind, done.fileId);
    } finally { onBusyChange(false); }
  }
  /** A picture from Files is copied into the page's own pictures, so the page never points at a ministry file. */
  async function fromFiles(kind: "banner" | "photo", fileId: string) {
    // Our own address: the storage does not let a page read from it.
    const response = await fetch(`/api/workspaces/${tenantId}/files/${fileId}/picture`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return problems("failed");
    const blob = await response.blob();
    return upload(kind, new File([blob], `picture.${blob.type.split("/")[1] ?? "jpg"}`, { type: blob.type }), () => undefined);
  }
  return <section className="overflow-hidden rounded-2xl border bg-card shadow-soft" aria-label={t("phone.summary")} data-builder-header="">
    {/* Only a picture uploaded for this page can be taken off it. Undo is kept by the toast from before the removal, so it still knows which one to put back. */}
    <div className="p-2 pb-0"><ImageSlot pill shape="cover" label={t("builder.cover")} tenantId={tenantId} url={showCover ? cover.src : null} onUrlFailed={cover.failed} onFile={(file, onProgress) => upload("banner", file, onProgress)} onLibrary={(id) => fromFiles("banner", id)}
      removeLabel={fromProfile.cover ? t("profile.useProfile") : undefined} onRemove={cover.fileId ? () => set("banner", null) : undefined} onUndo={() => set("banner", cover.fileId)} bytes={cover.fileId ? `${endpoint}/banner/picture` : undefined} /></div>
    {/* The photo sits half over a cover picture; with no picture it sits below, clear of "Add cover". */}
    <div className={cn("flex flex-col items-center gap-1 px-4 pb-3 text-center", showCover && cover.src ? "-mt-8" : "mt-3")}>
      <ImageSlot shape="circle" label={t("builder.photo")} tenantId={tenantId} url={photo.src} onUrlFailed={photo.failed} onFile={(file, onProgress) => upload("photo", file, onProgress)} onLibrary={(id) => fromFiles("photo", id)}
        removeLabel={fromProfile.photo ? t("profile.useProfile") : undefined} onRemove={photo.fileId ? () => set("photo", null) : undefined} onUndo={() => set("photo", photo.fileId)} bytes={photo.fileId ? `${endpoint}/photo/picture` : undefined}>
        <span aria-hidden="true" className="absolute inset-x-0 bottom-3 text-center text-xs font-medium text-muted-foreground">{initialsOf(name)}</span>
      </ImageSlot>
      <button type="button" onClick={onEdit} data-builder-profile="" className="mt-2 flex min-h-11 w-full flex-col items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="flex max-w-full items-center gap-2 text-base font-semibold"><span className="line-clamp-2 break-words">{name || t("builder.addName")}</span><Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{bio || t("builder.addBio")}</span>
      </button>
    </div>
  </section>;
}
