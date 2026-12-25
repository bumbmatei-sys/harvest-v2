/** The PDFs block's controls: the shared "latest or choose" fields with the ministry's public PDFs. */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PdfRowBody, pdfTitle } from "@/components/link-in-bio/blocks/bio-pdfs";
import { PickBlockFields } from "@/components/link-in-bio/pick-block-fields";
import type { BioBlock, BioPdf } from "@/lib/link-in-bio";

type Block = Extract<BioBlock, { type: "pdfs" }>;

export function PdfBlockFields({ block, tenantId, files, onChange, beforeLeaving }: {
  block: Block; tenantId: string; files: BioPdf[]; onChange: (patch: Partial<Block>) => void;
  /** Saves or asks before the editor is left; false when the person stays. */ beforeLeaving: (href: string) => Promise<boolean>;
}) {
  const t = useTranslations("LinkInBio.blocks"), router = useRouter();
  // The page's own order (newest first), so "Latest 3" here shows the same three as the page.
  const added = files.filter((file) => block.added.includes(file.id));
  const rest = files.filter((file) => !block.added.includes(file.id));
  return <div className="grid gap-4 sm:col-span-2">
    {/* Only what someone who edits the page puts here can ever be shown. */}
    <Field><FieldLabel htmlFor={`pdf-add-${block.id}`}>{t("pdfOnPage")}</FieldLabel>
      {added.length > 0 && <ul className="divide-y rounded-[20px] bg-muted px-3.5">{added.map((file) => <li key={file.id} className="flex items-center gap-3 py-2" data-pdf-added={file.id}>
        <PdfRowBody file={file} />
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("articleRemove", { title: pdfTitle(file.name) })}
          onClick={() => onChange({ added: block.added.filter((id) => id !== file.id), fileIds: block.fileIds.filter((id) => id !== file.id) })}><X aria-hidden="true" /></Button></li>)}</ul>}
      <NativeSelect id={`pdf-add-${block.id}`} className="min-h-11 w-full" value="" data-pdf-add="" disabled={!rest.length || block.added.length >= 60}
        onChange={(event) => { if (event.target.value) onChange({ added: [...block.added, event.target.value] }); }}>
        <NativeSelectOption value="">{t("pdfAddFile")}</NativeSelectOption>
        {rest.map((file) => <NativeSelectOption key={file.id} value={file.id}>{pdfTitle(file.name)}</NativeSelectOption>)}
      </NativeSelect></Field>
    <PickBlockFields block={{ id: block.id, title: block.title, mode: block.mode, slugs: block.fileIds, seeAll: block.seeAll }}
      items={added.map((file) => ({ slug: file.id, title: pdfTitle(file.name), row: <PdfRowBody file={file} /> }))}
      onChange={({ slugs, ...patch }) => onChange({ ...patch, ...(slugs ? { fileIds: slugs } : {}) })}
      create={{ label: t("pdfNew"), run: async () => {
        // Uploading from here is meant for the page: the dialog opens with "Public" chosen.
        const href = `/workspaces/${tenantId}/files?create=upload&visibility=public`;
        if (!await beforeLeaving(href)) return undefined;
        router.push(href);
        return null;
      } }}
      words={{ which: t("pdfWhich"), latest: t("articleLatest"), pick: t("pdfPick"), search: t("pdfSearch"), gone: t("pdfGone"), add: (count) => t("pdfAdd", { count }) }} />
  </div>;
}
