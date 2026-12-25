"use client";
import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Attachment } from "@/lib/social/composer-state";
import { MediaActions, MediaCard, useMoveFocus } from "@/components/social/media-card";
import { Button } from "@/components/ui/button";
import { socialMediaMimes } from "@/lib/social/media";
import { cn } from "@/lib/utils";

const accept = socialMediaMimes.filter((mime) => !["application/x-subrip", "text/vtt", "text/plain", "application/zip"].includes(mime)).join(",");

/**
 * The post card's media: the text field goes in as `children`, the attachments sit below it as a strip of cards (kit Attachment: the picture, upload state, reorder, alt text, remove) and the toolbar (add media, emoji) closes the card. Dragging a card reorders it, the arrow buttons do the
 * same from the keyboard (MediaActions), and files can be dropped anywhere on the card or chosen with the picker. Uploading is owned by the composer.
 */
export function MediaStrip({ attachments, add = true, onFiles, onMove, onRemove, onCancel, onAlt, toolbar, children }: {
  attachments: readonly Attachment[]; /** false: no picture can be added here. */ add?: boolean; onFiles: (files: File[]) => void; onMove: (from: number, to: number) => void; onRemove: (key: string) => void;
  onCancel: (key: string) => void; onAlt: (key: string, text: string) => void; toolbar?: React.ReactNode; children: React.ReactNode;
}) {
  const t = useTranslations("SocialPublish.media");
  const list = useRef<HTMLUListElement>(null), keepFocus = useMoveFocus(list, attachments);
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [dragging, setDragging] = useState<number | null>(null);
  return <div className={cn("rounded-xl border bg-card transition-colors", over && "border-primary bg-selected")} data-testid="media-dropzone"
    onDragOver={(event) => { if (add && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setOver(true); } }}
    onDragLeave={() => setOver(false)}
    onDrop={(event) => { setOver(false); if (add && event.dataTransfer.files.length) { event.preventDefault(); onFiles([...event.dataTransfer.files]); } }}>
    <div className="px-3 pt-3">{children}</div>
    {attachments.length > 0 && <ul ref={list} className="m-0 flex list-none flex-wrap gap-3 p-3" aria-label={t("listLabel")}>
      {attachments.map((item, index) => <li key={item.key} data-media-key={item.key} className="min-w-0" draggable={item.phase === "ready"} data-testid="media-item"
        onDragStart={(event) => { setDragging(index); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.key); }}
        onDragEnd={() => setDragging(null)}
        onDragOver={(event) => { if (dragging !== null && !event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
        onDrop={(event) => { if (dragging !== null) { event.preventDefault(); event.stopPropagation(); if (dragging !== index) onMove(dragging, index); setDragging(null); } }}>
        <MediaCard item={item} className={cn("w-[12.5rem]", dragging === index && "opacity-50")}>
          <MediaActions item={item} index={index} count={attachments.length} onMove={(to, way) => { keepFocus(item.key, way); onMove(index, to); }}
            onRemove={() => onRemove(item.key)} onCancel={() => onCancel(item.key)} onAlt={onAlt} />
        </MediaCard>
      </li>)}
    </ul>}
    <div className="flex items-center gap-1 border-t px-2 py-1" data-testid="post-toolbar">
      {add && <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("add")} title={t("dropHint")} onClick={() => input.current?.click()}><ImagePlus aria-hidden="true" /></Button>}
      {toolbar}
      <input ref={input} type="file" multiple accept={accept} className="sr-only" tabIndex={-1} aria-label={t("pickerLabel")} data-testid="media-input"
        onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) onFiles(files); }} />
    </div>
  </div>;
}
