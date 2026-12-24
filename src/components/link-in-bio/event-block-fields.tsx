/** The Events block's controls: the shared "latest or choose" fields with the events a visitor could see. */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EventRowBody } from "@/components/link-in-bio/blocks/bio-events";
import { PickBlockFields } from "@/components/link-in-bio/pick-block-fields";
import type { BioBlock, BioEventCard } from "@/lib/link-in-bio";

type Block = Extract<BioBlock, { type: "events" }>;

export function EventBlockFields({ block, tenantId, events, canCreate, onChange }: {
  block: Block; tenantId: string; events: BioEventCard[]; canCreate: boolean; onChange: (patch: Partial<Block>) => void;
}) {
  const t = useTranslations("LinkInBio.blocks"), router = useRouter();
  return <PickBlockFields block={block} items={events.map((event) => ({ slug: event.slug, title: event.title, row: <EventRowBody event={event} /> }))} onChange={onChange}
    create={canCreate ? { label: t("eventNew"), run: async () => { router.push(`/workspaces/${tenantId}/events`); return null; } } : undefined}
    words={{ which: t("eventWhich"), latest: t("eventNext"), pick: t("eventPick"), search: t("eventSearch"), gone: t("eventGone"), add: (count) => t("eventAdd", { count }) }} />;
}
