/** Harvest-owned: no kit code of its own. The round back button is button-group15's PhoneRoundButton (approved 2026-12-01); the layout is the founder's harvest-mobile prototype top bar of a full-screen detail (office.js Message, New message, New event). Notes: docs/ui-sources.md. */
"use client";
import { ArrowLeft } from "lucide-react";
import { PhoneRoundButton } from "./create-button";

/**
 * The top bar of a full-screen detail view on phones (an open message, a draft, an event): the round back button on the left, the view's name small in
 * the middle of the screen (the sides are equal) and one optional action on the right (a More menu or a Save or Send pill). The safe area at the top is kept clear.
 */
export function PhoneDetailHeader({ title, subtitle, backLabel, onBack, action, testId, strong = false }: { /** The name in bold, as a reader titles its file. */ strong?: boolean; title: string; /** A state under the name ("You're going"). */ subtitle?: string; backLabel: string; /** Left out where there is nowhere to go back to. */ onBack?: () => void; action?: React.ReactNode; testId?: string }) {
  return <div className="grid shrink-0 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-2 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2" data-testid={testId ?? "phone-detail-header"}>
    <div className="flex justify-start">{onBack && <PhoneRoundButton label={backLabel} onClick={onBack} data-testid="phone-detail-back"><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}</div>
    {subtitle ? <div className="min-w-0 text-center"><p className="truncate text-[15px] font-medium">{title}</p><p className="truncate text-xs text-muted-foreground" data-detail-subtitle="">{subtitle}</p></div>
      : title ? <p className={`min-w-0 truncate text-center text-[15px] ${strong ? "font-bold" : "font-medium"}`}>{title}</p> : <span aria-hidden="true" />}
    <div className="flex justify-end">{action}</div>
  </div>;
}
