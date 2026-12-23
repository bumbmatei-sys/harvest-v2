"use client";
import { ChevronLeft, Search, X } from "lucide-react";

/**
 * The Settings reference's header on every phone screen: a round back button (a close button on the list), the title left-aligned and bold, and a round search
 * button on the right that opens Settings search. The circles are 39px as drawn inside 44px buttons (settings.css).
 */
export function SettingsHeader({ title, onBack, backLabel, onSearch, searchLabel, closeIcon = false, testId }: {
  title: string; onBack: () => void; backLabel: string; onSearch: () => void; searchLabel: string; closeIcon?: boolean; testId?: string;
}) {
  return <header className="st-header phone-header-curve" data-testid={testId}>
    <button type="button" className="st-round" aria-label={backLabel} onClick={onBack}><span className="st-round-face">{closeIcon ? <X aria-hidden="true" className="size-5" /> : <ChevronLeft aria-hidden="true" className="size-6 rtl:rotate-180" />}</span></button>
    <h1>{title}</h1>
    <button type="button" className="st-round" aria-label={searchLabel} onClick={onSearch} data-settings-search=""><span className="st-round-face"><Search aria-hidden="true" className="size-5" /></span></button>
  </header>;
}
