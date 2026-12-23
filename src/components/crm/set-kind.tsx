"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useListSelection } from "@/components/list-selection";
import { contactKinds, type ContactKind } from "@/lib/contact-kinds";
import { notify } from "@/lib/toast";
import { useCrmRequest } from "./request";

/** The People list's bulk action: add or remove one kind for the chosen people, with Undo for exactly the people it changed. */
export function SetKind({ tenantId }: { tenantId: string }) {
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
      if (!undone.ok) notify.error(undone.error);
      router.refresh();
    }) } : undefined });
    selection!.clear();
    router.refresh();
  }
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="responsive" disabled={busy || selection.selected.size === 0}><Tag aria-hidden="true" />{t("setKind")}</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      {contactKinds.map((kind) => <DropdownMenuItem key={`add-${kind}`} className="max-lg:min-h-11" onSelect={() => void apply([kind], [])}>{t("addKind", { kind: t(`kinds.${kind}`) })}</DropdownMenuItem>)}
      <DropdownMenuSeparator />
      {contactKinds.map((kind) => <DropdownMenuItem key={`remove-${kind}`} className="max-lg:min-h-11" onSelect={() => void apply([], [kind])}>{t("removeKind", { kind: t(`kinds.${kind}`) })}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
