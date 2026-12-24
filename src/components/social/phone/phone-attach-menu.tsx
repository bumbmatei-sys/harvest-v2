/** Derived from Shadcn UI Kit item dropdown-menu3 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useRef } from "react";
import { FileTextIcon, FolderIcon, ImagePlusIcon, ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { attachAccept } from "@/lib/social/phone-composer";

/** The attachment icon of the phone toolbar and its small anchored menu (Eden 13): Photo or video, PDF document (when the media rules take PDFs), Files. */
export function PhoneAttachMenu({ onFiles }: { onFiles: (files: File[]) => void }) {
  const t = useTranslations("SocialPublish.phone"), mediaT = useTranslations("SocialPublish.media"), pickerLabel = mediaT("pickerLabel");
  const media = useRef<HTMLInputElement>(null), pdf = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null);
  const change = (event: React.ChangeEvent<HTMLInputElement>) => { const picked = [...(event.target.files ?? [])]; event.target.value = ""; if (picked.length) onFiles(picked); };
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="icon-responsive" className="rounded-full" aria-label={t("attach")} data-testid="phone-attach">
            <ImageIcon aria-hidden="true" className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" sideOffset={8} className="min-w-56 rounded-2xl p-1.5">
          <DropdownMenuItem className="min-h-11 gap-3 text-base" onSelect={() => media.current?.click()}>
            <ImagePlusIcon aria-hidden="true" className="opacity-60" size={16} />
            {t("photoVideo")}
          </DropdownMenuItem>
          {attachAccept.pdf && <DropdownMenuItem className="min-h-11 gap-3 text-base" onSelect={() => pdf.current?.click()}>
            <FileTextIcon aria-hidden="true" className="opacity-60" size={16} />
            {t("pdf")}
          </DropdownMenuItem>}
          <DropdownMenuItem className="min-h-11 gap-3 text-base" onSelect={() => files.current?.click()}>
            <FolderIcon aria-hidden="true" className="opacity-60" size={16} />
            {t("files")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input ref={media} type="file" multiple accept={attachAccept.media} className="sr-only" tabIndex={-1} aria-label={pickerLabel} data-testid="phone-input-media" onChange={change} />
      {attachAccept.pdf && <input ref={pdf} type="file" multiple accept={attachAccept.pdf} className="sr-only" tabIndex={-1} aria-label={pickerLabel} data-testid="phone-input-pdf" onChange={change} />}
      <input ref={files} type="file" multiple accept={attachAccept.files} className="sr-only" tabIndex={-1} aria-label={pickerLabel} data-testid="phone-input-files" onChange={change} />
    </>
  );
}
