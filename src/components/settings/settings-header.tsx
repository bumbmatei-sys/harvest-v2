"use client";
import { ArrowLeft, Search, X } from "lucide-react";

/**
 * The Settings reference's header on every phone screen: a round back button (a close button on the list), the title left-aligned and bold, and a round search
 * button on the right that opens Settings search. The buttons are 39px as drawn and keep a 44px tap area (settings.css).
 */
export function SettingsHeader({ title, onBack, backLabel, onSearch, searchLabel, closeIcon = false, testId }: {
  title: string; onBack: () => void; backLabel: string; onSearch: () => void; searchLabel: string; closeIcon?: boolean; testId?: string;
}) {
  return <header className="st-header" data-testid={testId}>
    <button type="button" className="st-round" aria-label={backLabel} onClick={onBack}>{closeIcon ? <X aria-hidden="true" className="size-5" /> : <ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />}</button>
    <h1>{title}</h1>
    <button type="button" className="st-round" aria-label={searchLabel} onClick={onSearch} data-settings-search=""><Search aria-hidden="true" className="size-5" /></button>
  </header>;
}
