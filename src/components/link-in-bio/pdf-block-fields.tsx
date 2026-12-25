/** The PDFs block's controls: the shared "latest or choose" fields with the ministry's public PDFs. */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PdfRowBody, pdfTitle } from "@/components/link-in-bio/blocks/bio-pdfs";
import { PickBlockFields } from "@/components/link-in-bio/pick-block-fields";
import type { BioBlock, BioPdf } from "@/lib/link-in-bio";

type Block = Extract<BioBlock, { type: "pdfs" }>;

export function PdfBlockFields({ block, tenantId, files, onChange, beforeLeaving }: {
  block: Block; tenantId: string; files: BioPdf[]; onChange: (patch: Partial<Block>) => void;
  /** Saves or asks before the editor is left; false when the person stays. */ beforeLeaving: (href: string) => Promise<boolean>;
}) {
  const t = useTranslations("LinkInBio.blocks"), router = useRouter();
  return <PickBlockFields block={{ id: block.id, title: block.title, mode: block.mode, slugs: block.fileIds, seeAll: block.seeAll }}
    items={files.map((file) => ({ slug: file.id, title: pdfTitle(file.name), row: <PdfRowBody file={file} /> }))}
    onChange={({ slugs, ...patch }) => onChange({ ...patch, ...(slugs ? { fileIds: slugs } : {}) })}
    create={{ label: t("pdfNew"), run: async () => {
      const href = `/workspaces/${tenantId}/files?create=upload`;
      if (!await beforeLeaving(href)) return undefined;
      router.push(href);
      return null;
    } }}
    words={{ which: t("pdfWhich"), latest: t("articleLatest"), pick: t("pdfPick"), search: t("pdfSearch"), gone: t("pdfGone"), add: (count) => t("pdfAdd", { count }) }} />;
}
