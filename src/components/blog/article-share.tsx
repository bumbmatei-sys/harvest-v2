/** Shares the article's own address: the phone's share sheet, else the address is copied. Built like components/events/share-event.tsx. */
"use client";
import { useTranslations } from "next-intl";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/toast";

export function ArticleShare({ title }: { title: string }) {
  const t = useTranslations("Blog.public");
  return <Button type="button" variant="secondary" size="icon" className="size-11 shrink-0 rounded-full" aria-label={t("share")} onClick={async () => {
    const url = window.location.href;
    if (navigator.share) { await navigator.share({ title, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); notify.success(t("linkCopied")); } catch { notify.error(t("copyFailed")); }
  }}><Share2 aria-hidden="true" /></Button>;
}
