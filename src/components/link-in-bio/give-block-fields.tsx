/** Harvest-owned composition (founder drawings, 24 Dec 2026): the Give block's title, look and a switch per way, with adding a way on the spot. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { GivingTile } from "@/components/giving/giving-logos";
import { AddWayPanel } from "@/components/giving/ways-to-give-add";
import { bioLimits, type BioBlock } from "@/lib/link-in-bio";
import { tapArea } from "@/lib/tap-area";
import { cn } from "@/lib/utils";
import type { GivingPublicMethod } from "@/lib/ways-to-give";

type Block = Extract<BioBlock, { type: "giving" }>;

export function GiveBlockFields({ block, problem, tenantId, methods, canAdd, onChange, onAdded }: {
  block: Block; problem: boolean; tenantId: string; methods: GivingPublicMethod[]; canAdd: boolean; onChange: (patch: Partial<Block>) => void; onAdded: (method: GivingPublicMethod) => void;
}) {
  const t = useTranslations("LinkInBio"), tg = useTranslations("WaysToGive");
  const [adding, setAdding] = useState(false);
  const look = block.look ?? "list", off = block.off ?? [];
  // Only ways that still exist are remembered, so removed ones never fill the block's limit.
  const toggle = (id: string, shown: boolean) => onChange({ off: (shown ? off.filter((x) => x !== id) : [...off, id]).filter((x) => methods.some((method) => method.id === x)) });
  return <div className="grid gap-4 sm:col-span-2" data-give-block-fields="">
    <Field data-invalid={problem || undefined}><FieldLabel htmlFor={`g-${block.id}`}>{t("blocks.giveHeading")}</FieldLabel>
      <Input id={`g-${block.id}`} className="min-h-11" maxLength={bioLimits.messageTitle} value={block.title} aria-invalid={problem || undefined} onChange={(event) => onChange({ title: event.target.value })} />{problem && <FieldError>{t("links.labelProblem")}</FieldError>}</Field>
    <div className="grid gap-2"><p className="text-sm font-medium" id={`g-look-${block.id}`}>{t("blocks.giveLook")}</p>
      <div role="group" aria-labelledby={`g-look-${block.id}`} className="grid grid-cols-2 gap-2.5">
        {(["list", "tiles"] as const).map((value) => <button key={value} type="button" aria-pressed={look === value} data-give-look={value} onClick={() => onChange({ look: value })}
          className={cn("rounded-2xl border-2 border-transparent bg-muted p-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", look === value && "border-primary bg-selected")}>
          <span aria-hidden="true" className={cn("mb-2 grid h-[52px] content-center gap-[5px]", value === "tiles" && "grid-cols-3")}>
            {Array.from({ length: value === "tiles" ? 6 : 3 }, (_, index) => <i key={index} className={cn("rounded-[5px] bg-card shadow-xs", value === "tiles" ? "h-[22px]" : "h-3")} />)}
          </span>{t(value === "list" ? "blocks.giveList" : "blocks.giveTiles")}
        </button>)}
      </div>
    </div>
    <div className="grid gap-2"><p className="text-sm font-medium">{t("blocks.giveShow")}</p>
      <div className="divide-y overflow-hidden rounded-[20px] bg-muted">
        {methods.map((method) => <div key={method.id} className="flex min-h-14 items-center gap-3 ps-3.5 pe-4" data-give-switch={method.kind}>
          <GivingTile kind={method.kind} size="sm" /><span className="min-w-0 flex-1 truncate font-semibold">{tg(`kinds.${method.kind}`)}</span>
          <label className="flex h-11 min-w-12 shrink-0 items-center justify-end"><Switch className={tapArea.switch} checked={!off.includes(method.id)} aria-label={tg("showLabel", { label: method.label })} onCheckedChange={(checked) => toggle(method.id, checked)} /></label>
        </div>)}
        {canAdd && <Button type="button" variant="ghost" className="min-h-[54px] w-full justify-start rounded-none px-3.5 text-base font-semibold text-primary" data-give-add="" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />{tg("add")}</Button>}
      </div>
    </div>
    {adding && <AddWayPanel endpoint={`/api/workspaces/${tenantId}/giving/methods`} method={null} onClose={() => setAdding(false)}
      onSaved={(saved) => { setAdding(false); if (saved.enabled) onAdded(saved); }} />}
  </div>;
}
