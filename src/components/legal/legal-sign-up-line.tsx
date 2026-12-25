/** Harvest-owned: the one line under sign-in that links the texts a new account agrees to; no ticked box. Nothing while the pages are off. No kit code. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLegalPages } from "./legal-provider";

export function LegalSignUpLine() {
  const t = useTranslations("Legal"), on = useLegalPages();
  if (!on) return null;
  const link = (id: string) => function LegalLink(words: React.ReactNode) { return <Link href={`/legal/${id}`} prefetch={false} className="font-medium text-foreground underline underline-offset-2">{words}</Link>; };
  return <p className="mt-4 text-center text-pretty text-[0.84375rem] leading-normal text-muted-foreground" data-legal-sign-up="">{t.rich("signUp", { terms: link("terms"), privacy: link("privacy"), guidelines: link("guidelines") })}</p>;
}
