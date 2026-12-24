/** Harvest-owned: the sign-up forms list's "New form" dialog, shared with the automations picker; shared Dialog, Checkbox and Button only. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { NewListRow } from "@/components/newsletter/new-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useRequest } from "@/hooks/use-request";

export type SignupListChoice = { id: string; name: string; audience?: string };

/** The short create of a sign-up form: its lists; the ready template does the rest. A list can be made on the spot. */
export function NewSignupFormDialog({ tenantId, lists, open, onOpenChange, onCreated }: { tenantId: string; lists: readonly SignupListChoice[]; open: boolean; onOpenChange: (open: boolean) => void; onCreated: (id: string) => void }) {
  const t = useTranslations("NewsletterForms"), request = useRequest();
  // Untouched, the only list there is comes chosen.
  const [chosen, setChosen] = useState<string[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const picked = chosen ?? (lists.length === 1 ? [lists[0].id] : []);
  const toggle = (id: string, on: boolean) => setChosen(on ? [...picked, id] : picked.filter((x) => x !== id));
  const show = (next: boolean) => { if (busy) return; setChosen(null); setError(""); onOpenChange(next); };
  async function create() {
    setBusy(true); setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/newsletter/forms`, { method: "POST", body: { listIds: picked } });
    setBusy(false);
    if (!result.ok) { setError(t("list.createFailed")); return; }
    setChosen(null); onOpenChange(false); onCreated(result.data.id);
  }
  return <Dialog open={open} onOpenChange={show}>
    <DialogContent><DialogHeader><DialogTitle>{t("new.title")}</DialogTitle></DialogHeader>
      <fieldset className="space-y-1"><legend className="mb-2 text-sm font-medium">{t("new.lists")}</legend>
        <NewListRow tenantId={tenantId} onCreated={(id) => setChosen([...picked, id])} />
        {lists.map((list) => <Label key={list.id} htmlFor={`new-list-${list.id}`} className="flex min-h-11 items-center gap-3 font-normal">
          <Checkbox id={`new-list-${list.id}`} checked={picked.includes(list.id)} onCheckedChange={(value) => toggle(list.id, value === true)} />
          <span className="min-w-0 truncate">{list.name}</span>{list.audience && <span className="ms-auto truncate text-xs text-muted-foreground">{list.audience}</span>}</Label>)}</fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => show(false)}>{t("new.cancel")}</Button>
        <Button type="button" className="min-h-11" disabled={busy || picked.length === 0} onClick={() => void create()} data-create-signup-form>{t("new.create")}</Button>
      </DialogFooter></DialogContent></Dialog>;
}
