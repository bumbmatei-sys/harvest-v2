/** Harvest-owned: the character count near a limit ("259 of 280"), with how far over above it in red. */
"use client";
import { useTranslations } from "next-intl";
import type { CharacterCount } from "@/lib/social/characters";
import { overBy } from "@/lib/social/counts";
import { cn } from "@/lib/utils";

export function CountLine({ count, testId }: { count: CharacterCount; testId: string }) {
  const t = useTranslations("SocialPublish.count"), over = overBy(count);
  return <p data-testid={testId} className={cn("text-end text-xs tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")}>
    {over > 0 && <span className="block">{t("over", { over })}</span>}{t("of", { used: count.used, limit: count.limit! })}</p>;
}
