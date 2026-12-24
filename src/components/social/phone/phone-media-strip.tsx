/** Derived from Shadcn UI Kit item attachment4 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { ArrowLeftRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MediaCard } from "@/components/social/media-card";
import { AltText } from "@/components/social/media-strip";
import type { Attachment as Item } from "@/lib/social/composer-state";

/** The phone composer's media strip above the toolbar: one card per file filled by its picture, two across, with reorder, alt text and remove. */
export function PhoneMediaStrip({ attachments, onMove, onRemove, onAlt }: {
  attachments: readonly Item[]; onMove: (from: number, to: number) => void; onRemove: (key: string) => void; onAlt: (key: string, text: string) => void;
}) {
  const t = useTranslations("SocialPublish.media"), phone = useTranslations("SocialPublish.phone");
  if (attachments.length === 0) return null;
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 py-2" aria-label={t("listLabel")} data-testid="phone-media">
      {attachments.map((item, index) => (
        <li key={item.key} className="min-w-0" data-testid="phone-media-item">
          <MediaCard item={item}>
            <div className="flex w-full items-center justify-between">
              {item.phase === "ready" && attachments.length > 1 ? <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-responsive" aria-label={phone("mediaActions", { name: item.name })}><ArrowLeftRight aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start">
                  <DropdownMenuItem className="min-h-11" disabled={index === 0} onSelect={() => onMove(index, index - 1)}><ChevronLeft aria-hidden="true" />{t("moveEarlier", { name: item.name })}</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" disabled={index === attachments.length - 1} onSelect={() => onMove(index, index + 1)}><ChevronRight aria-hidden="true" />{t("moveLater", { name: item.name })}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu> : <span />}
              {item.phase === "ready" && (item.kind === "image" || item.kind === "gif") && <AltText item={item} onAlt={onAlt} />}
              <Button type="button" variant="ghost" size="icon-responsive" aria-label={item.phase === "ready" || item.phase === "failed" || item.phase === "quarantined" ? t("remove", { name: item.name }) : t("cancel")} onClick={() => onRemove(item.key)}><X aria-hidden="true" /></Button>
            </div>
          </MediaCard>
        </li>
      ))}
    </ul>
  );
}
