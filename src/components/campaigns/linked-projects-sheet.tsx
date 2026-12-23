/** Harvest-owned composition, no kit code of its own: the shared Linked card in PhoneDrawer (Dialog from 1024px). */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { PhoneDrawer } from "@/components/phone-drawer";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Whether a document is in a project this person may read; false until the answer says so. */
export function useHasLinkedProjects(tenantId: string, docId: string, refresh: unknown) {
  const request = useRequest(), [has, setHas] = useState(false);
  useEffect(() => {
    let current = true;
    void request<{ projects: unknown[] }>(`/api/workspaces/${tenantId}/linked-projects/doc/${docId}`, { method: "GET" }).then((result) => { if (current) setHas(result.ok && result.data.projects.length > 0); });
    return () => { current = false; };
  }, [request, tenantId, docId, refresh]);
  return has;
}

export function DocProjectsSheet({ tenantId, docId, open, onOpenChange }: { tenantId: string; docId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("LinkedRecords"), phone = useMediaQuery("(max-width: 1023.98px)");
  const card = <LinkedRecords tenantId={tenantId} record={{ kind: "doc", id: docId }} />;
  if (phone) return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={t("projects")} data-doc-projects=""><div className="px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{card}</div></PhoneDrawer>;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent data-doc-projects="" aria-describedby={undefined} className="max-h-[92dvh] max-w-md overflow-y-auto"><DialogHeader><DialogTitle>{t("projects")}</DialogTitle></DialogHeader>{card}</DialogContent>
  </Dialog>;
}
