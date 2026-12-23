/** Harvest-owned composition of the shared Dialog, Field and Button, taken from the Audience page's "New list"; no kit code of its own. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useCrmRequest } from "@/components/crm/request";
import { cn } from "@/lib/utils";

/** The short create of a newsletter list: only a name. The caller says what happens with the new list. */
export function NewListDialog({ tenantId, open, onOpenChange, initialName = "", onCreated }: { tenantId: string; open: boolean; onOpenChange: (open: boolean) => void; initialName?: string; onCreated: (id: string) => void }) {
  const t = useTranslations("NewsletterAudience"), request = useCrmRequest();
  const [typed, setTyped] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const name = typed ?? initialName;
  const show = (next: boolean) => { if (busy) return; setTyped(null); setError(""); onOpenChange(next); };
  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // Inside another form (a picker in an editor) this submit must stay here.
    event.stopPropagation();
    setBusy(true); setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/newsletter/audience/lists`, { method: "POST", body: { name } });
    setBusy(false);
    if (!result.ok) { setError(result.status === 409 ? t("nameTakenOrChanged") : result.error); return; }
    setTyped(null); onOpenChange(false); onCreated(result.data.id);
  }
  return <Dialog open={open} onOpenChange={show}>
    <DialogContent><form onSubmit={save} className="space-y-4">
      <DialogHeader><DialogTitle>{t("newList")}</DialogTitle></DialogHeader>
      <Field><FieldLabel htmlFor="audience-new-list-name">{t("listName")}</FieldLabel><Input id="audience-new-list-name" value={name} onChange={(event) => setTyped(event.target.value)} maxLength={100} required autoFocus className="h-11 lg:h-9" /></Field>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={() => show(false)} className="min-h-11 lg:min-h-9">{t("cancel")}</Button><Button type="submit" disabled={busy || !name.trim()} className="min-h-11 lg:min-h-9">{t("save")}</Button></DialogFooter>
    </form></DialogContent>
  </Dialog>;
}

/** "New list" as the first row of a list picker drawn as checkboxes: the new list comes back chosen, and what was typed around it stays. */
export function NewListRow({ tenantId, onCreated, className }: { tenantId: string; onCreated: (id: string) => void; className?: string }) {
  const t = useTranslations("NewsletterAudience"), router = useRouter();
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="ghost" className={cn("min-h-11 w-full justify-start gap-3 px-0 font-medium", className)} data-create-new="" onClick={() => setOpen(true)}><Plus aria-hidden="true" />{t("newList")}</Button>
    {/* The list itself is read on the server; the page is read again with the new one chosen. */}
    <NewListDialog tenantId={tenantId} open={open} onOpenChange={setOpen} onCreated={(id) => { onCreated(id); router.refresh(); }} />
  </>;
}
