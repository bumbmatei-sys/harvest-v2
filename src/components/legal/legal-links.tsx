/** Harvest-owned: the three legal texts as one quiet line of links, for public footers. Nothing while the pages are off. No kit code. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { legalIds } from "@/content/legal/documents";
import { cn } from "@/lib/utils";
import { useLegalPages } from "./legal-provider";

export function LegalLinks({ className }: { className?: string }) {
  const t = useTranslations("Legal"), on = useLegalPages();
  if (!on) return null;
  return <nav aria-label={t("linksLabel")} className={cn("flex flex-wrap items-center gap-x-4", className)} data-legal-links="">
    {legalIds.map((id) => <Link key={id} href={`/legal/${id}`} prefetch={false} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">{t(`short.${id}`)}</Link>)}
  </nav>;
}
