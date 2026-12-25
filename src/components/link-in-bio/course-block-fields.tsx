/** The Courses and products block's controls: the shared "latest or choose" fields with the items a signed-out visitor could open. */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCourseLine } from "@/components/link-in-bio/blocks/bio-catalog";
import { PickBlockFields } from "@/components/link-in-bio/pick-block-fields";
import { CardPicture } from "@/components/cards/card-parts";
import { publicCoverSrc } from "@/lib/catalog";
import type { BioBlock, BioCatalogCard } from "@/lib/link-in-bio";

type Block = Extract<BioBlock, { type: "catalog" }>;

export function CourseBlockFields({ block, tenantId, courses, canCreate, onChange, beforeLeaving }: {
  block: Block; tenantId: string; courses: BioCatalogCard[]; canCreate: boolean; onChange: (patch: Partial<Block>) => void;
  /** Saves or asks before the editor is left; false when the person stays. */ beforeLeaving: (href: string) => Promise<boolean>;
}) {
  const t = useTranslations("LinkInBio.blocks"), router = useRouter(), line = useCourseLine();
  const item = (card: BioCatalogCard) => ({ slug: card.id, title: card.title, row: <>
    <CardPicture picture={card.cover ? publicCoverSrc(card.slug) : null} seed={card.id} className="size-14 shrink-0 rounded-2xl" />
    <span className="min-w-0 flex-1 text-start"><span className="line-clamp-2 text-[15px] leading-snug font-semibold break-words">{card.title}</span>
      <span className="block truncate text-[13px] text-muted-foreground">{line(card)}</span></span></> });
  // "Latest 3" shows the listed ones; a by-link-only item appears only when chosen.
  const ordered = block.mode === "latest" ? courses.filter((card) => card.listed) : courses;
  // Changing the title alone leaves a block saved before this as it was; choosing anything gives it the new controls' look.
  return <PickBlockFields block={{ id: block.id, title: block.title, mode: block.mode ?? "chosen", slugs: block.itemIds, seeAll: block.seeAll ?? false }} items={ordered.map(item)}
    onChange={({ slugs, ...patch }) => onChange({ ...patch, ...(slugs ? { itemIds: slugs } : {}), ...(block.mode || patch.mode || (!slugs && patch.seeAll === undefined) ? {} : { mode: "chosen" as const }) })}
    create={canCreate ? { label: t("courseNew"), run: async () => {
      const href = `/workspaces/${tenantId}/products/new/course`;
      if (!await beforeLeaving(href)) return undefined;
      router.push(href);
      return null;
    } } : undefined}
    words={{ which: t("courseWhich"), latest: t("articleLatest"), pick: t("coursePick"), search: t("courseSearch"), gone: t("courseGone"), add: (count) => t("courseAdd", { count }) }} />;
}
