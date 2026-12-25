/** Harvest-owned composition of the shared AlertDialog and Button: asks once to agree to new legal texts, over the page the person was on. No kit code. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { legalIds } from "@/content/legal/documents";

/** Never over the screens where a person takes their data or deletes their account without agreeing. */
const open_without = /^\/account\/(?:profile|delete|privacy)(?:\/|$)/;

export function LegalPrompt() {
  const t = useTranslations("Legal"), path = usePathname();
  const [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  async function agree() {
    setBusy(true); setFailed(false);
    const ok = await fetch("/api/account/legal", { method: "POST" }).then((response) => response.ok, () => false);
    setBusy(false);
    if (ok) setAgreed(true); else setFailed(true);
  }
  return <AlertDialog open={!agreed && !open_without.test(path)}>
    <AlertDialogContent data-legal-prompt="">
      <AlertDialogHeader>
        <AlertDialogTitle>{t("promptTitle")}</AlertDialogTitle>
        <AlertDialogDescription>{t("promptBody")}</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="flex flex-col" aria-label={t("readIt")} role="group">
        {legalIds.map((id) => <Link key={id} href={`/legal/${id}`} target="_blank" rel="noopener" prefetch={false} className="inline-flex min-h-11 items-center justify-between border-b text-sm font-medium last:border-b-0">
          {t(`short.${id}`)}<span className="text-muted-foreground">{t("readIt")}</span></Link>)}
      </div>
      {failed && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
      <AlertDialogFooter>
        <Button type="button" size="lg" className="h-12 w-full rounded-full" disabled={busy} onClick={() => void agree()}>{t("agree")}</Button>
      </AlertDialogFooter>
      <p className="flex flex-wrap justify-center gap-x-4 text-xs text-muted-foreground">
        <Link href="/account/profile" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-2">{t("download")}</Link>
        <Link href="/account/delete" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-2">{t("delete")}</Link>
      </p>
    </AlertDialogContent>
  </AlertDialog>;
}
