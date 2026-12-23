/** Harvest-owned composition of the shared name drawer and Button, the shared name drawer; no kit code of its own. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCrmRequest } from "@/components/crm/request";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { cn } from "@/lib/utils";

/** The short create of a newsletter list: only a name. The caller says what happens with the new list. */
export function NewListDialog({ tenantId, open, onOpenChange, initialName = "", onCreated }: { tenantId: string; open: boolean; onOpenChange: (open: boolean) => void; initialName?: string; onCreated: (id: string) => void }) {
  const t = useTranslations("NewsletterAudience"), request = useCrmRequest();
  async function save(name: string) {
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/newsletter/audience/lists`, { method: "POST", body: { name } });
    if (!result.ok) return result.status === 409 ? t("nameTakenOrChanged") : result.error;
    onCreated(result.data.id);
  }
  return <NameSheet open={open} onOpenChange={onOpenChange} title={t("newList")} label={t("listName")} initial={initialName} maxLength={100} submitLabel={t("save")} onSubmit={save} />;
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
