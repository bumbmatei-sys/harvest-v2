/** Harvest-owned helpers, no kit code: the outline file icon and size text shared by the Library Resources and Downloads screens (FA-7). Notes: docs/ui-sources.md. */
"use client";
import { useSyncExternalStore } from "react";
import { useFormatter } from "next-intl";
import { FileAudio, FileImage, FileText, FileVideo } from "lucide-react";
import { fileSizeFormat } from "@/lib/catalog";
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
  return (size: number) => format.number(...fileSizeFormat(size));
}

const noSubscription = () => () => {};
/** Whether this browser can keep offline copies; null while rendering on the server (not known yet). */
export function useOfflineSupported(): boolean | null {
  return useSyncExternalStore<boolean | null>(noSubscription, offlineSupported, () => null);
}
