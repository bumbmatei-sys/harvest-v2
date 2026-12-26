/** Harvest-owned: the sign-up forms list's "New form" dialog, shared with the automations picker; the shared quick sheet and Checkbox only. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { NewListRow } from "@/components/newsletter/new-list";
import { Checkbox } from "@/components/ui/checkbox";
import { QuickSheet } from "@/components/quick-create/quick-form";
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
  if (!open) return null;
  return <QuickSheet formId="signup-form" title={t("new.title")} submitLabel={t("new.create")} busyLabel={t("new.create")} busy={busy} submitDisabled={picked.length === 0} error={error} onClose={() => show(false)} onSubmit={() => void create()}>
    <fieldset className="space-y-1" data-new-signup-form=""><legend className="mb-2 text-xs font-medium text-muted-foreground">{t("new.lists")}</legend>
      <NewListRow tenantId={tenantId} onCreated={(id) => setChosen([...picked, id])} />
      {lists.map((list) => <Label key={list.id} htmlFor={`new-list-${list.id}`} className="flex min-h-11 items-center gap-3 font-normal">
        <Checkbox id={`new-list-${list.id}`} checked={picked.includes(list.id)} onCheckedChange={(value) => toggle(list.id, value === true)} />
        <span className="min-w-0 truncate">{list.name}</span>{list.audience && <span className="ms-auto truncate text-xs text-muted-foreground">{list.audience}</span>}</Label>)}</fieldset>
  </QuickSheet>;
}
