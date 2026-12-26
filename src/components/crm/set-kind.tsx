"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useListSelection } from "@/components/list-selection";
import { contactKinds, type ContactKind } from "@/lib/contact-kinds";
import { notify } from "@/lib/toast";
import { useCrmRequest } from "./request";
import { readAgainIfReachable } from "@/hooks/use-once";

/** The People list's bulk action: add or remove one kind for the chosen people, with Undo for exactly the people it changed. */
export function SetKind({ tenantId, people }: { tenantId: string; /** The page's people and what each has now. */ people: readonly { id: string; kinds: readonly ContactKind[] }[] }) {
  const t = useTranslations("Crm"), selectionT = useTranslations("ListSelection"), selection = useListSelection(), router = useRouter(), crmRequest = useCrmRequest();
  const [busy, setBusy] = useState(false);
  if (!selection) return null;
  const send = (ids: string[], add: ContactKind[], remove: ContactKind[]) =>
    crmRequest<{ changed: number; ids: string[] }>(`/api/workspaces/${tenantId}/contacts/kinds`, { method: "POST", body: { ids, add, remove } });
  async function apply(add: ContactKind[], remove: ContactKind[]) {
    setBusy(true);
    const result = await send([...selection!.selected], add, remove);
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return; }
    const { changed, ids } = result.data;
    // One kind at a time, so putting it back is the opposite change to the same people.
    notify.success(t("kindsUpdated", { count: changed }), { duration: 10_000, action: ids.length ? { label: selectionT("undo"), onClick: () => void send(ids, remove, add).then((undone) => {
      if (undone.ok) router.refresh(); else { notify.error(undone.error); void readAgainIfReachable(() => router.refresh()); }
    }) } : undefined });
    selection!.clear();
    router.refresh();
  }
  const chosen = people.filter((person) => selection.selected.has(person.id));
  // Checked when everyone chosen has the kind, mixed when only some do. A tap gives it to all, or takes it from all once all have it.
  const state = (kind: ContactKind) => {
    const having = chosen.filter((person) => person.kinds.includes(kind)).length;
    return having === 0 ? false : having === chosen.length ? true : "indeterminate" as const;
  };
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="responsive" disabled={busy || selection.selected.size === 0}><Tag aria-hidden="true" />{t("setKind")}</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52" sheetTitle={t("setKind")}>
      {contactKinds.map((kind) => <DropdownMenuCheckboxItem key={kind} className="max-lg:min-h-11" checked={state(kind)} onCheckedChange={() => void (state(kind) === true ? apply([], [kind]) : apply([kind], []))}>{t(`kinds.${kind}`)}</DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
