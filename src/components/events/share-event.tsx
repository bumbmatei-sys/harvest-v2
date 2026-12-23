/** Shares an event's public address; an event that has none yet opens the place where it is listed. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/toast";

export function ShareEvent({ url, listHref, title }: { url: string | null; listHref: string; title: string }) {
  const t = useTranslations("EventBuilder");
  const body = <><Share2 aria-hidden="true" />{t("share")}</>;
  if (!url) return <Button asChild data-round="" className="h-11 rounded-full px-6"><Link href={listHref}>{body}</Link></Button>;
  return <Button type="button" data-round="" className="h-11 rounded-full px-6" onClick={async () => {
    if (navigator.share) { await navigator.share({ title, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); notify.success(t("linkCopied")); } catch { notify.error(t("copyFailed")); }
  }}>{body}</Button>;
}
