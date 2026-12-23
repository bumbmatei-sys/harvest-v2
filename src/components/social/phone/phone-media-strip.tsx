/** Derived from Shadcn UI Kit item attachment4 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { ArrowLeftRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { AltText, MediaThumb } from "@/components/social/media-strip";
import type { Attachment as Item } from "@/lib/social/composer-state";

const cardState = (item: Item) => item.phase === "ready" ? "done" : item.phase === "failed" || item.phase === "quarantined" ? "error" : item.phase === "verifying" ? "processing" : "uploading";

/** The phone composer's media strip above the toolbar: one small card per file with its thumbnail, upload state and progress, reorder, alt text and remove. */
export function PhoneMediaStrip({ attachments, onMove, onRemove, onAlt }: {
  attachments: readonly Item[]; onMove: (from: number, to: number) => void; onRemove: (key: string) => void; onAlt: (key: string, text: string) => void;
}) {
  const t = useTranslations("SocialPublish.media"), phone = useTranslations("SocialPublish.phone");
  const phaseText = (item: Item) => item.phase === "hashing" ? t("preparing", { percent: item.progress }) : item.phase === "uploading" ? t("uploading", { percent: item.progress })
    : item.phase === "verifying" ? t("verifying") : item.phase === "quarantined" ? t("quarantined") : item.phase === "failed" ? item.error ?? t("failed") : t(`kind.${item.kind}`);
  if (attachments.length === 0) return null;
  // One picture stands large in the post card, as drawn; more, or a file still on its way, are the small cards.
  const only = attachments.length === 1 && attachments[0].phase === "ready" && (attachments[0].kind === "image" || attachments[0].kind === "gif") ? attachments[0] : null;
  if (only) return <div className="relative aspect-video overflow-hidden rounded-2xl bg-muted" data-testid="phone-media"><div className="size-full" data-testid="phone-media-item">
    <MediaThumb item={only} alt={only.altText} />
    <Button type="button" variant="secondary" size="icon-responsive" className="absolute top-2 right-2 rounded-full" aria-label={t("remove", { name: only.name })} onClick={() => onRemove(only.key)}><X aria-hidden="true" /></Button>
    <div className="absolute bottom-2 left-2 rounded-full bg-secondary"><AltText item={only} onAlt={onAlt} /></div>
  </div></div>;
  return (
    <ul className="-mx-4 flex w-auto list-none gap-3 overflow-x-auto px-4 py-2 [scrollbar-width:none]" aria-label={t("listLabel")} data-testid="phone-media">
      {attachments.map((item, index) => (
        <li key={item.key} className="shrink-0" data-testid="phone-media-item">
          <Attachment size="sm" orientation="vertical" state={cardState(item)} className="w-36 has-data-[slot=attachment-content]:w-36">
            <AttachmentMedia className="aspect-square h-16 w-full">
              <MediaThumb item={item} alt={item.altText} />
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle title={item.name}>{item.name}</AttachmentTitle>
              <AttachmentDescription>{phaseText(item)}</AttachmentDescription>
              {(item.phase === "hashing" || item.phase === "uploading") && <Progress value={item.progress} aria-label={t("progressLabel", { name: item.name })} className="mt-1 h-1.5" />}
            </AttachmentContent>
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
          </Attachment>
        </li>
      ))}
    </ul>
  );
}
