"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { Illustration } from "@/components/illustration/illustration";
import { FollowSystemTheme } from "@/components/theme-controls";
import { Button } from "@/components/ui/button";

/** Joining the Harvest team from an invitation link; the second check is set up right after. */
export function TeamJoinScreen({ invite }: { invite: string }) {
  const t = useTranslations("StaffCheck");
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  async function join() {
    setBusy(true); setFailed(false);
    const response = await fetch("/api/platform/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite }) }).catch(() => null);
    if (response?.ok) { window.location.replace("/platform/check"); return; }
    setBusy(false); setFailed(true);
  }
  return <div className="flex min-h-dvh flex-col bg-background px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
    <FollowSystemTheme />
    <header className="flex items-center justify-center gap-2 py-6 text-base font-semibold lg:justify-start"><HarvestLogo className="size-6" />{t("brand")}</header>
    <main id="main-content" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col items-center justify-center gap-3 pb-16 text-center">
      <Illustration name="teamCheck" size="lg" />
      <h1 className="mt-4 text-2xl font-bold tracking-tight">{t("joinTitle")}</h1>
      <p className="max-w-xs text-base text-muted-foreground lg:max-w-none">{t("joinBody")}</p>
      {failed && <p role="alert" className="text-sm font-medium text-destructive">{t("joinFailed")}</p>}
      <Button type="button" className="mt-2 h-13 w-full rounded-full text-base font-semibold" disabled={busy} onClick={() => void join()}>{t("join")}</Button>
    </main>
  </div>;
}
