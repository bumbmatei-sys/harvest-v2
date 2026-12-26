"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCheck } from "lucide-react";
import { EarlyTap } from "@/components/early-tap";
import { Button } from "@/components/ui/button";
import { request } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** "Mark all read": moves this person's read marker to now, then reads the page again. */
export function MarkActivityRead() {
  const t = useTranslations("PersonalHome.activity"), router = useRouter(), [busy, setBusy] = useState(false);
  async function mark() {
    setBusy(true);
    const result = await request("/api/account/activity/feed", { method: "POST" });
    if (result.ok) router.refresh(); else notify.error(result.error);
    setBusy(false);
  }
  return <EarlyTap><Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => void mark()}><CheckCheck aria-hidden="true" />{t("markRead")}</Button></EarlyTap>;
}
