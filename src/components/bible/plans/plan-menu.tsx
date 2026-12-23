/** The ••• of a followed plan: the shared PhoneMoreSheet and ConfirmDialog. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleStop, Info, Settings2, Share, Type } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { planHref } from "./plan-rows";
import { useSharePlan } from "./share-plan";
import { usePlanRequest } from "./use-plan-request";

export function PlanMenu({ planId, title, onTextSettings, settings = true }: { planId: string; title: string; onTextSettings?: () => void; /** false on the settings screen itself. */ settings?: boolean }) {
  const t = useTranslations("ReadingPlans"), router = useRouter(), { send } = usePlanRequest(), share = useSharePlan();
  const [confirm, setConfirm] = useState(false);
  async function stop() {
    if (!await send(`/api/account/reading-plans/${planId}`, "DELETE")) return;
    router.replace("/bible/plans");
    router.refresh();
  }
  return <>
    <PhoneHeaderActions className="justify-self-end"><PhoneMoreSheet title={t("options")} label={t("options")} className="flex size-11 rounded-full! border border-border bg-card lg:flex" actions={[
      ...(onTextSettings ? [{ id: "text", label: t("textSettings"), icon: Type, onSelect: onTextSettings }] : []),
      { id: "share", label: t("share"), icon: Share, onSelect: () => void share(planId, title) },
      ...(settings ? [{ id: "settings", label: t("planSettings"), icon: Settings2, onSelect: () => router.push(`${planHref(planId)}/settings`) }] : []),
      { id: "about", label: t("about"), icon: Info, onSelect: () => router.push(planHref(planId)) },
      { id: "stop", label: t("stopPlan"), icon: CircleStop, destructive: true, onSelect: () => setConfirm(true) },
    ]} /></PhoneHeaderActions>
    <StopDialog open={confirm} onOpenChange={setConfirm} onStop={() => void stop()} />
  </>;
}

export function StopDialog({ open, onOpenChange, onStop }: { open: boolean; onOpenChange: (open: boolean) => void; onStop: () => void }) {
  const t = useTranslations("ReadingPlans");
  return <ConfirmDialog open={open} onOpenChange={onOpenChange} title={t("stopTitle")} description={t("stopText")} confirmLabel={t("stopPlan")} cancelLabel={t("cancel")} onConfirm={onStop} />;
}
