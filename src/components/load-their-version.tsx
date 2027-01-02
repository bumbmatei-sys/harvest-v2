"use client";
/** After somebody else saved first: their version is loaded only after the person agrees to lose what they changed. */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";

/** `beforeLoad` lets an editor stand down its own leave-the-page question: this one has been answered. */
export function LoadTheirVersion({ beforeLoad }: { beforeLoad?: () => void }) {
  const t = useTranslations("TheirVersion");
  const [asking, setAsking] = useState(false), [loading, setLoading] = useState(false);
  // After the render that stood the question down.
  useEffect(() => { if (loading) window.location.reload(); }, [loading]);
  return <>
    <Button type="button" variant="outline" data-round="" className="min-h-11 rounded-full px-5 text-foreground" onClick={() => setAsking(true)}>{t("load")}</Button>
    <ConfirmDialog tone="neutral" centered open={asking} onOpenChange={setAsking} title={t("title")} description={t("body")} confirmLabel={t("load")} cancelLabel={t("keep")} onConfirm={() => { beforeLoad?.(); setLoading(true); }} />
  </>;
}
