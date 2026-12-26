"use client";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

/** For a form that is part of a page, with no window to close: while `dirty`, leaving the page asks first (docs/plans/lost-words.md). */
export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const t = useTranslations("ComponentsUiSheet"), { destination, setDestination, leave } = useUnsavedChangesGuard(dirty);
  return <ConfirmDialog open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("discardTitle")} description={t("discardBody")}
    confirmLabel={t("discard")} cancelLabel={t("keepEditing")} onConfirm={leave} />;
}
