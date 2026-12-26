/** Harvest-owned composition of the shared phone drawer (a centred window from 1024px) and Button: asks once to agree to new legal texts, over the page the person was on. No kit code. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import type { LegalId } from "@/content/legal/documents";

/** Never over the first steps, nor the screens where a person takes their data or deletes their account without agreeing. */
const open_without = /^\/account\/(?:onboarding|profile|delete|privacy)(?:\/|$)/;

export function LegalPrompt({ texts }: { texts: { id: LegalId; version: string; changed?: string }[] }) {
  const t = useTranslations("Legal"), path = usePathname();
  const [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  async function agree() {
    setBusy(true); setFailed(false);
    const response = await fetch("/api/account/legal", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: texts.map(({ id, version }) => ({ id, version })) }) }).catch(() => null);
    // A newer text has come out since this was shown: the page is read again, to show that one.
    if (response?.status === 409) { window.location.reload(); return; }
    setBusy(false);
    if (response?.ok) setAgreed(true); else setFailed(true);
  }
  return <PhoneSheet open={!agreed && !open_without.test(path)}>
    <PhoneSheetContent title={t("promptTitle")} closeLabel={t("back")} staysOpen data-legal-prompt="" className="overflow-y-auto">
      <div className="flex flex-col gap-3 pt-1">
        <ul className="overflow-hidden rounded-2xl bg-card px-4 shadow-soft">
          {texts.map(({ id, changed }) => <li key={id} className="border-b last:border-b-0">
            <Link href={`/legal/${id}`} target="_blank" rel="noopener" prefetch={false} className="flex min-h-14 items-center gap-3 py-2 text-[15px] font-medium">
              <span className="min-w-0 flex-1">{t(`short.${id}`)}{changed && <span className="block text-sm font-normal text-muted-foreground">{t("changed", { what: changed })}</span>}</span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" /></Link>
          </li>)}
        </ul>
        {failed && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
        <Button type="button" size="lg" className="h-12 w-full rounded-full" disabled={busy} onClick={() => void agree()}>{t("agree")}</Button>
        <p className="flex flex-wrap justify-center gap-x-4 text-xs text-muted-foreground">
          <Link href="/account/profile" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-2">{t("download")}</Link>
          <Link href="/account/delete" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-2">{t("delete")}</Link>
        </p>
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
