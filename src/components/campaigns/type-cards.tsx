"use client";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { TypePicture } from "@/components/campaigns/type-picture";
import type { campaignTypes } from "@/lib/campaigns";
import { cn } from "@/lib/utils";

type CampaignType = typeof campaignTypes[number];
/** The order of the drawing. */
const order: readonly CampaignType[] = ["mission_trip", "local_outreach", "evangelistic_crusade", "conference", "fundraiser", "church_planting", "course_launch", "custom_project"];

/**
 * The eight project types as picture tiles with their names (a radio group). Used by the start page, where picking one begins a draft, and by the Type
 * drawer, where it changes the draft's type. No state of its own: the caller owns the value, the busy flag and what happens on a pick.
 */
export function TypeCards({ value, onPick, disabled, labelledBy, className }: { value: CampaignType | null; onPick: (type: CampaignType) => void; disabled?: boolean; labelledBy: string; className?: string }) {
  const t = useTranslations("CampaignWizard");
  return <div role="radiogroup" aria-labelledby={labelledBy} className={cn("grid grid-cols-2 gap-x-3 gap-y-4", className)}>
    {order.map((type) => {
      const selected = value === type;
      return <button key={type} type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={() => onPick(type)} data-project-type={type}
        className="group flex min-w-0 flex-col gap-2 rounded-[20px] text-start outline-none disabled:cursor-not-allowed disabled:opacity-60">
        <span className={cn("relative block rounded-[20px] shadow-soft group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50", selected && "outline-[3px] outline-offset-2 outline-[var(--hv-blue)]")}>
          <TypePicture type={type} className="aspect-[400/288] w-full rounded-[20px]" />
          {selected && <span aria-hidden="true" className="absolute end-2.5 top-2.5 flex size-7 items-center justify-center rounded-full bg-[var(--hv-blue)] text-[var(--hv-tile-fg)]"><Check className="size-4 stroke-[3]" /></span>}
        </span>
        <span className="min-w-0 px-1 text-[15px] font-semibold break-words">{type === "custom_project" ? t("somethingElse") : t(`types.${type}.label`)}</span>
      </button>;
    })}
  </div>;
}
