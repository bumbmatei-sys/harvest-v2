"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";

/** One action of a Home row's sheet: a link, or a request that returns whether it worked (the page then refreshes). */
export type RowAction = { id: string; label: string; href?: string; run?: () => Promise<boolean>; primary?: boolean };

/**
 * A Home row that opens a bottom sheet instead of navigating (the founder's Home reference, 18 Dec 2026): the row's own content is the trigger, the sheet is titled
 * with the row, shows a short detail line and the row's actions as full-width buttons (the first primary). Used only with the unified menu; the earlier Home keeps its links.
 */
export function HomeRowSheet({ title, detail, actions, children, className, href, ...props }: { title: string; /** From 1024px (the desktop Home) the row navigates here instead of opening the sheet. */ href?: string; detail?: string; actions: readonly RowAction[]; children: React.ReactNode; className?: string } & Omit<React.ComponentProps<"button">, "title">) {
  const t = useTranslations("MinistryHome"), shell = useTranslations("ComponentsAppShell");
  const router = useRouter();
  const [open, setOpen] = React.useState(false), [busy, setBusy] = React.useState(false), [error, setError] = React.useState(false);
  const button = "min-h-12 w-full rounded-[12px] px-4 text-[15px] font-[600]";
  async function run(action: RowAction) {
    if (!action.run) return;
    setBusy(true); setError(false);
    const ok = await action.run().catch(() => false);
    setBusy(false);
    if (!ok) { setError(true); return; }
    setOpen(false); router.refresh();
  }
  return <PhoneSheet open={open} onOpenChange={setOpen}>
    <PhoneSheetTrigger asChild><button type="button" className={cn("flex w-full min-w-0 items-center text-start", className)} {...props} onClick={(event) => { if (href && window.matchMedia("(min-width: 1024px)").matches) { event.preventDefault(); router.push(href); } }}>{children}</button></PhoneSheetTrigger>
    <PhoneSheetContent fit title={title} closeLabel={shell("phoneBack")}>
      {detail && <p className="text-muted-foreground mb-4 text-sm">{detail}</p>}
      <div className="flex flex-col gap-2.5">
        {actions.map((action, index) => {
          const variant = index === 0 ? "default" : "secondary";
          const cls = cn(button, index !== 0 && "bg-[var(--hv-avatar)] text-foreground hover:bg-[var(--hv-avatar)]/80");
          return action.href ? <Button key={action.id} variant={variant} asChild className={cls}><Link href={action.href} onClick={() => setOpen(false)}>{action.label}</Link></Button>
            : <Button key={action.id} type="button" variant={variant} className={cls} disabled={busy} onClick={() => void run(action)}>{action.label}</Button>;
        })}
        {error && <p role="alert" className="text-destructive text-sm">{t("couldNotUpdate")}</p>}
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
