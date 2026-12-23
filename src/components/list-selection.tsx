"use client";
import { useTranslations } from "next-intl";
import { createContext, useContext, useState } from "react";
import { ListChecks, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneSheetClose, phoneSheetOption } from "@/components/phone-nav/phone-sheet";

/**
 * The list's select mode, for any list: the choice (only rows of the page shown), the bar with the count and the list's own bulk actions, and the
 * ••• "Select" row that opens it on a phone. The list draws the checkboxes; the server checks every id it is sent.
 */
export type ListSelection = {
  selected: ReadonlySet<string>; /** The phone list's selection mode, opened from •••. */ selecting: boolean;
  toggle: (id: string, on: boolean) => void; setAll: (ids: string[], on: boolean) => void; start: () => void; clear: () => void;
};
const SelectionContext = createContext<ListSelection | null>(null);
/** Null where the list offers no bulk change. */
export const useListSelection = () => useContext(SelectionContext);

/** `listKey` names the page shown: a new filter, search or page starts with nobody chosen. */
export function ListSelectionProvider({ listKey, enabled, children }: { listKey: string; enabled: boolean; children: React.ReactNode }) {
  const [state, setState] = useState<{ key: string; selected: ReadonlySet<string>; selecting: boolean }>({ key: listKey, selected: new Set(), selecting: false });
  if (state.key !== listKey) setState({ key: listKey, selected: new Set(), selecting: false });
  const change = (ids: string[], on: boolean) => setState((current) => {
    const selected = new Set(current.selected);
    for (const id of ids) if (on) selected.add(id); else selected.delete(id);
    return { ...current, selected };
  });
  const value: ListSelection = {
    selected: state.selected, selecting: state.selecting,
    toggle: (id, on) => change([id], on), setAll: change,
    start: () => setState((current) => ({ ...current, selecting: true })),
    clear: () => setState((current) => ({ ...current, selected: new Set(), selecting: false })),
  };
  return <SelectionContext.Provider value={enabled ? value : null}>{children}</SelectionContext.Provider>;
}

/** The ••• "Select" row that opens selection on the phone list. */
export function SelectRow({ variant }: { variant: "sheet" | "menu" }) {
  const t = useTranslations("ListSelection"), selection = useListSelection();
  if (!selection) return null;
  if (variant === "menu") return <Button type="button" variant="ghost" size="responsive" className="hidden justify-start phone-list:inline-flex" onClick={selection.start}><ListChecks aria-hidden="true" />{t("select")}</Button>;
  return <PhoneSheetClose asChild><button type="button" className={phoneSheetOption} onClick={selection.start}><ListChecks aria-hidden="true" />{t("select")}</button></PhoneSheetClose>;
}

/** Shown above the list while selecting: how many, the list's actions, and leaving the selection. */
export function SelectionBar({ children }: { children: React.ReactNode }) {
  const t = useTranslations("ListSelection"), selection = useListSelection();
  if (!selection || (!selection.selecting && selection.selected.size === 0)) return null;
  return <div data-selection-bar="" className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-y bg-card px-4 py-1.5 phone-list:border-t-0 phone-list:bg-background phone-list:px-0">
    <p className="min-w-0 flex-1 text-sm font-medium" aria-live="polite">{t("selectedCount", { count: selection.selected.size })}</p>
    {children}
    <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("end")} onClick={selection.clear}><X aria-hidden="true" /></Button>
  </div>;
}
