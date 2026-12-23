/** Harvest-owned helpers, no kit code: the outline file icon and size text shared by the Library Resources and Downloads screens (FA-7). Notes: docs/ui-sources.md. */
"use client";
import { useSyncExternalStore } from "react";
import { useFormatter } from "next-intl";
import { FileAudio, FileImage, FileText, FileVideo } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { fileSize } from "@/lib/catalog";
import type { MyResource } from "@/lib/my-resources";
import { offlineSupported } from "@/lib/offline-files";

/** Outline icon by file type (a product file, with no type, by its name). */
export function ResourceIcon({ resource, className }: { resource: Pick<MyResource, "mime" | "name">; className?: string }) {
  const type = resource.mime ?? "";
  const Icon = type.startsWith("image/") || /\.(?:png|jpe?g|gif|webp|heic|avif)$/i.test(resource.name) ? FileImage
    : type.startsWith("audio/") || /\.(?:mp3|m4a|wav|ogg|aac|flac)$/i.test(resource.name) ? FileAudio
    : type.startsWith("video/") || /\.(?:mp4|m4v|mov|webm)$/i.test(resource.name) ? FileVideo : FileText;
  return <Icon aria-hidden="true" className={className} />;
}

export function useSizeText() {
  const format = useFormatter();
  // Whole words for bytes ("81 bytes"), short names above that ("2 kB").
  return (size: number) => { const { value, unit } = fileSize(size); return format.number(value, { style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short" }); };
}

/**
 * The file's bytes for the signed-in person, through the existing authorised routes: a course resource from its lesson attachment link (signed for 60
 * seconds, read fresh each time), a product file from the address the files route hands out after it checks the grant. Null when refused or offline.
 */
export function useResourceAddress() {
  const request = useRequest();
  return async (resource: MyResource): Promise<string | null> => {
    if (resource.source === "lesson") {
      const result = await request<{ items: { lessonId: string; fileId: string; downloadHref: string }[] }>(`/api/catalog/${encodeURIComponent(resource.slug)}/resources`, { method: "GET" });
      if (!result.ok) return null;
      return result.data.items.find((item) => item.lessonId === resource.lessonId && item.fileId === resource.fileId)?.downloadHref ?? null;
    }
    const result = await request<{ url: string }>(`/api/catalog/${encodeURIComponent(resource.slug)}/files/${encodeURIComponent(resource.fileId)}`, { method: "GET" });
    return result.ok ? result.data.url : null;
  };
}

const noSubscription = () => () => {};
/** Whether this browser can keep offline copies; null while rendering on the server (not known yet). */
export function useOfflineSupported(): boolean | null {
  return useSyncExternalStore<boolean | null>(noSubscription, offlineSupported, () => null);
}
