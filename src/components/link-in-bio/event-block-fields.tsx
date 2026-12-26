/** The Events block's controls: the shared "latest or choose" fields with the events a visitor could see. */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EventRowBody } from "@/components/link-in-bio/blocks/bio-events";
import { PickBlockFields } from "@/components/link-in-bio/pick-block-fields";
import type { BioBlock, BioEventCard } from "@/lib/link-in-bio";

type Block = Extract<BioBlock, { type: "events" }>;

export function EventBlockFields({ block, tenantId, events, canCreate, onChange, beforeLeaving }: {
  block: Block; tenantId: string; events: BioEventCard[]; canCreate: boolean; onChange: (patch: Partial<Block>) => void;
  /** Saves or asks before the editor is left; false when the person stays. */ beforeLeaving: (href: string) => Promise<boolean>;
}) {
  const t = useTranslations("LinkInBio.blocks"), router = useRouter();
  const item = (event: BioEventCard) => ({ slug: event.slug, title: event.title, row: <EventRowBody event={event} /> });
  // A choice made on an earlier date of a series shows as that series.
  const current = (slug: string) => events.find((event) => event.was?.includes(slug))?.slug ?? slug;
  return <PickBlockFields block={{ ...block, slugs: [...new Set(block.slugs.map(current))] }} items={events.map(item)} onChange={onChange}
    create={canCreate ? { label: t("eventNew"), run: async () => {
      const href = `/workspaces/${tenantId}/events/new`;
      if (!await beforeLeaving(href)) return undefined;
      router.push(href);
      return null;
    } } : undefined}
    words={{ which: t("eventWhich"), latest: t("eventNext"), pick: t("eventPick"), search: t("eventSearch"), gone: t("eventGone"), add: (count) => t("eventAdd", { count }) }} />;
}
