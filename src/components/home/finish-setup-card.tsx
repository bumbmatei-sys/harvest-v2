/* Built from the installed shadcn Card and Button (no kit code). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** Shown on the personal Home to someone who left the ministry questions halfway: never forced, one tap to go on or to let it be. */
export function FinishSetupCard() {
  const t = useTranslations("FirstSteps.finish"), request = useRequest(), [gone, setGone] = useState(false);
  if (gone) return null;
  async function later() {
    setGone(true);
    const result = await request("/api/account/onboarding/resume", { method: "DELETE" });
    if (!result.ok) { setGone(false); notify.error(result.error); }
  }
  return <Card className="mx-auto mb-4 w-full max-w-[1200px] shadow-soft" data-finish-setup=""><CardContent className="space-y-3">
    <h2 className="text-base font-semibold">{t("title")}</h2>
    <div className="flex flex-wrap gap-2">
      <Button asChild className="min-h-11 rounded-full px-5"><Link href="/welcome" prefetch={false}>{t("continue")}</Link></Button>
      <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => void later()}>{t("notNow")}</Button>
    </div>
  </CardContent></Card>;
}
