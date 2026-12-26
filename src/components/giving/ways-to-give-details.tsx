/** Harvest-owned composition: the shared phone drawer (drawer1) or a window (Dialog) with rows to copy (founder drawings, 24 Dec 2026). */
"use client";
import { useTranslations } from "next-intl";
import { Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/copy-button";
import { GivingTile } from "@/components/giving/giving-logos";
import { GivingPanel } from "@/components/giving/ways-to-give-panel";
import { copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";
import { formatIban, type GivingPublicMethod } from "@/lib/ways-to-give";

/** How to give with Zelle or by bank transfer: the details, each with its own copy button, and one button for the main thing (the address, or everything). */
export function GivingDetails({ method, onClose }: { method: GivingPublicMethod | null; onClose: () => void }) {
  const t = useTranslations("WaysToGive"), tc = useTranslations("ComponentsCopyButton");
  if (!method) return null;
  const bank = method.kind === "bank_transfer", email = method.handle?.includes("@");
  const rows: { key: string; label: string; value: string; copy: string }[] = [];
  const add = (key: string, label: string, value: string | null, copy = value) => { if (value && copy) rows.push({ key, label, value, copy }); };
  if (bank) {
    add("holder", t("public.accountHolder"), method.accountHolder);
    add("iban", t("public.iban"), method.iban && formatIban(method.iban), method.iban);
    add("bic", t("public.bic"), method.bic);
    add("reference", t("public.reference"), method.note);
  } else {
    add("handle", t(email ? "public.email" : "public.phone"), method.handle);
    add("name", t("public.name"), method.accountHolder);
  }
  const all = bank ? rows.map((row) => `${row.label}: ${row.copy}`).join("\n") : method.handle ?? "";
  async function copyAll() {
    if (await copyText(all) === "failed") notify.error(tc("failed")); else notify.success(tc("copied"));
  }
  return <GivingPanel onClose={onClose} title={bank ? t("kinds.bank_transfer") : t("public.giveWith", { platform: t(`kinds.${method.kind}`) })} data-giving-details={method.kind}>
    {!bank && <div className="flex justify-center"><GivingTile kind={method.kind} /></div>}
    <p className="text-center text-sm text-muted-foreground">{bank ? t("public.bankSteps") : t("public.zelleSteps")}</p>
    <ul className="divide-y overflow-hidden rounded-[18px] bg-foreground/[0.07]">
      {rows.map((row) => <li key={row.key} className="flex items-center gap-2 py-2 ps-4 pe-1.5" data-giving-detail={row.key}>
        <div className="min-w-0 flex-1"><p className="text-[13px] text-muted-foreground">{row.label}</p><p className="font-semibold break-all tabular-nums">{row.value}</p></div>
        <CopyButton value={row.copy} label={t("public.copy", { item: row.label })} className="size-11 text-primary" />
      </li>)}
    </ul>
    <Button type="button" data-accent-action="" className="min-h-[52px] w-full rounded-full text-base" onClick={() => void copyAll()}>
      <Copy aria-hidden="true" />{bank ? t("public.copyAll") : t(email ? "public.copyEmail" : "public.copyPhone")}
    </Button>
  </GivingPanel>;
}
