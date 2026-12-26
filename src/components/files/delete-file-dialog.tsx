/** Harvest-owned: the shared confirm window (and, where people already have the file, its one-button form) over the Files delete routes. No kit code. */
"use client";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useRequest } from "@/hooks/use-request";
import type { HarvestFile } from "@/lib/files-screen";

type Uses = { uses: { kind: "lesson" | "course" | "product" | "article" | "public_page" | "link_page" | "newsletter" | "project" | "service" | "doc" | "private_doc" | "post" | "auto_reply" | "reply"; name: string }[]; holders: number };

/** One question that names where the file is used. A file of a product or course people already have cannot be deleted: how many, and what to do. */
export function DeleteFileDialog({ tenantId, file, onClose, onDeleted }: { tenantId: string; file: HarvestFile; onClose: () => void; onDeleted: () => void }) {
  const t = useTranslations("FilesScreen.delete"), format = useFormatter(), request = useRequest();
  const [found, setFound] = useState<Uses | null>(null), [failed, setFailed] = useState("");
  const endpoint = `/api/workspaces/${tenantId}/files/${file.id}`;
  useEffect(() => {
    let live = true;
    void request<Uses>(endpoint, { method: "GET" }).then((result) => { if (!live) return; if (result.ok) setFound(result.data); else setFailed(result.error); });
    return () => { live = false; };
  }, [request, endpoint]);
  const places = (uses: Uses["uses"]) => format.list(uses.map((use) => (use.name ? t(`named.${use.kind}`, { name: use.name }) : t(`unnamed.${use.kind}`))));
  if (found && found.holders > 0) return <AlertDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{t("heldTitle", { name: file.name })}</AlertDialogTitle>
        <AlertDialogDescription>{t("held", { count: found.holders, places: places(found.uses) })}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogAction size="responsive" className="rounded-full" onClick={onClose}>{t("close")}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
  if (!found && !failed) return null;
  // Where the file is used is not known: say so and offer no Delete.
  if (failed) return <AlertDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{t("title", { name: file.name })}</AlertDialogTitle><AlertDialogDescription role="alert">{failed}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogAction size="responsive" className="rounded-full" onClick={onClose}>{t("close")}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
  return <ConfirmDialog open onOpenChange={(open) => { if (!open) onClose(); }} title={t("title", { name: file.name })}
    description={found!.uses.length ? t("used", { places: places(found!.uses) }) : t("unused")} confirmLabel={t("confirm")} busyLabel={t("deleting")} cancelLabel={t("cancel")}
    onConfirm={async () => {
      const result = await request(endpoint, { method: "DELETE" });
      if (!result.ok) return result.error;
      onDeleted();
    }} />;
}
