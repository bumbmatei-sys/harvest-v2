"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { ListChecks, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneSheetClose, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { contactKinds, type ContactKind } from "@/lib/contact-kinds";
import { useCrmRequest } from "./request";

type Selection = {
  tenantId: string; selected: ReadonlySet<string>; /** The phone list's selection mode, opened from •••. */ selecting: boolean;
  toggle: (id: string, on: boolean) => void; setAll: (ids: string[], on: boolean) => void; start: () => void; clear: () => void;
};
const SelectionContext = createContext<Selection | null>(null);
/** Null where the list offers no bulk change (organizations, the newsletter audience, view only). */
export const useSelection = () => useContext(SelectionContext);

/** People chosen in the list, shared by the table, the phone rows and the ••• menu. A new filter or page starts with nobody chosen. */
export function SelectionProvider({ tenantId, listKey, enabled, children }: { tenantId: string; listKey: string; enabled: boolean; children: React.ReactNode }) {
  const [state, setState] = useState<{ key: string; selected: ReadonlySet<string>; selecting: boolean }>({ key: listKey, selected: new Set(), selecting: false });
  if (state.key !== listKey) setState({ key: listKey, selected: new Set(), selecting: false });
  const change = (ids: string[], on: boolean) => setState((current) => {
    const selected = new Set(current.selected);
    for (const id of ids) if (on) selected.add(id); else selected.delete(id);
    return { ...current, selected };
  });
  const value: Selection = {
    tenantId, selected: state.selected, selecting: state.selecting,
    toggle: (id, on) => change([id], on), setAll: change,
    start: () => setState((current) => ({ ...current, selecting: true })),
    clear: () => setState((current) => ({ ...current, selected: new Set(), selecting: false })),
  };
  return <SelectionContext.Provider value={enabled ? value : null}>{children}</SelectionContext.Provider>;
}

/** The ••• "Select" row that opens selection on the phone list. */
export function SelectRow({ variant }: { variant: "sheet" | "menu" }) {
  const t = useTranslations("Crm"), selection = useSelection();
  if (!selection) return null;
  if (variant === "menu") return <Button type="button" variant="ghost" size="responsive" className="hidden justify-start phone-list:inline-flex" onClick={selection.start}><ListChecks aria-hidden="true" />{t("selectPeople")}</Button>;
  return <PhoneSheetClose asChild><button type="button" className={phoneSheetOption} onClick={selection.start}><ListChecks aria-hidden="true" />{t("selectPeople")}</button></PhoneSheetClose>;
}

/** Shown above the list while people are chosen: how many, "Set kind", and leaving the selection. */
export function SelectionBar() {
  const t = useTranslations("Crm"), selection = useSelection(), router = useRouter(), crmRequest = useCrmRequest();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState("");
  if (!selection) return null;
  const count = selection.selected.size;
  const open = selection.selecting || count > 0;
  async function apply(add: ContactKind[], remove: ContactKind[]) {
    setBusy(true); setError(""); setDone("");
    const result = await crmRequest<{ changed: number }>(`/api/workspaces/${selection!.tenantId}/contacts/kinds`, { method: "POST", body: { ids: [...selection!.selected], add, remove } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setDone(t("kindsUpdated", { count: result.data.changed }));
    selection!.clear();
    router.refresh();
  }
  return <>
    <p role="status" className="sr-only">{done}</p>
    {open && <div data-selection-bar="" className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-y bg-card px-4 py-1.5 phone-list:border-t-0 phone-list:bg-background phone-list:px-0">
      <p className="min-w-0 flex-1 text-sm font-medium" aria-live="polite">{t("selectedCount", { count })}</p>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="responsive" disabled={busy || count === 0}><Tag aria-hidden="true" />{t("setKind")}</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {contactKinds.map((kind) => <DropdownMenuItem key={`add-${kind}`} className="max-lg:min-h-11" onSelect={() => void apply([kind], [])}>{t("addKind", { kind: t(`kinds.${kind}`) })}</DropdownMenuItem>)}
          <DropdownMenuSeparator />
          {contactKinds.map((kind) => <DropdownMenuItem key={`remove-${kind}`} className="max-lg:min-h-11" onSelect={() => void apply([], [kind])}>{t("removeKind", { kind: t(`kinds.${kind}`) })}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("endSelection")} disabled={busy} onClick={selection.clear}><X aria-hidden="true" /></Button>
      {error && <p role="alert" className="w-full text-xs text-destructive">{error}</p>}
    </div>}
  </>;
}
