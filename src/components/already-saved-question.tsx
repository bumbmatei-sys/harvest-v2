"use client";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";

/** "This may already be recorded": asked before what was sent without an answer is sent again as something new. */
export function AlreadySavedQuestion({ asking, title, confirm }: { asking: ((yes: boolean) => void) | null; title: string; confirm: string }) {
  const t = useTranslations("Fundraising");
  return <ConfirmDialog tone="neutral" centered open={asking !== null} onOpenChange={(next) => { if (!next) asking?.(false); }} title={title} confirmLabel={confirm} cancelLabel={t("cancel")} onConfirm={() => { asking?.(true); }} />;
}
