/** Derived from Shadcn UI Kit item attachment4 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useRef } from "react";
import { useTranslations } from "next-intl";

import { MediaActions, MediaCard, useMoveFocus } from "@/components/social/media-card";
import type { Attachment as Item } from "@/lib/social/composer-state";

/** The phone composer's media strip above the toolbar: one card per file filled by its picture, two across, with reorder, alt text and remove. */
export function PhoneMediaStrip({ attachments, onMove, onRemove, onAlt }: {
  attachments: readonly Item[]; onMove: (from: number, to: number) => void; onRemove: (key: string) => void; onAlt: (key: string, text: string) => void;
}) {
  const t = useTranslations("SocialPublish.media");
  const list = useRef<HTMLUListElement>(null), keepFocus = useMoveFocus(list, attachments);
  if (attachments.length === 0) return null;
  return (
    <ul ref={list} className="m-0 grid list-none grid-cols-2 gap-3 p-0 py-2" aria-label={t("listLabel")} data-testid="phone-media">
      {attachments.map((item, index) => (
        <li key={item.key} className="min-w-0" data-media-key={item.key} data-testid="phone-media-item">
          <MediaCard item={item}>
            <MediaActions item={item} index={index} count={attachments.length} onMove={(to, way) => { keepFocus(item.key, way); onMove(index, to); }}
              onRemove={() => onRemove(item.key)} onCancel={() => onRemove(item.key)} onAlt={onAlt} />
          </MediaCard>
        </li>
      ))}
    </ul>
  );
}
