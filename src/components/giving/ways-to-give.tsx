/** Derived from Shadcn UI Kit item payment-methods1 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, ExternalLink } from "lucide-react";

import { Card } from "@/components/ui/card";
import { GivingTile } from "@/components/giving/giving-logos";
import { GivingDetails } from "@/components/giving/ways-to-give-details";
import { ReportGiving } from "@/components/giving/ways-to-give-report";
import { givingHref, shortGivingUrl, type GivingPublicMethod } from "@/lib/ways-to-give";

export type GivingLook = "list" | "tiles";

/** What a way says under its button text: its own line, else the handle, else what tapping it shows. A bank transfer's note is the reference, not a line. */
export function useGivingLine() {
  const t = useTranslations("WaysToGive.public");
  return (method: Pick<GivingPublicMethod, "kind" | "note" | "handle" | "url">) => method.kind === "bank_transfer" ? t("bankLine")
    : method.note ?? (method.kind === "zelle" ? t("zelleLine") : method.handle ?? (method.url ? shortGivingUrl(method.url) : ""));
}

/** One row of the public card, also the "How it looks" preview of the add drawer. */
export function GivingRowBody({ method }: { method: Pick<GivingPublicMethod, "kind" | "label" | "note" | "handle" | "url"> }) {
  const line = useGivingLine();
  const Icon = givingHref(method) ? ExternalLink : ChevronRight;
  return <><GivingTile kind={method.kind} />
    <span className="min-w-0 flex-1 text-start"><span className="block font-semibold break-words">{method.label}</span><span className="block truncate text-[13px] text-muted-foreground">{line(method)}</span></span>
    <Icon aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" /></>;
}

/**
 * The public Give card (founder drawings, 24 Dec 2026): "Gifts go straight to the ministry", then each way as a row or a tile. A way with a link opens the
 * service in a new tab; Zelle and a bank transfer open the details to copy. One component for the public page, the give page and the previews; `inert`
 * makes it non-navigating (previews). Nothing is fetched and nothing is paid here.
 */
export function WaysToGive({ methods, title, ministryName, look = "list", inert = false, headingLevel = 2, reportUrl }: {
  methods: GivingPublicMethod[]; title?: string; ministryName: string; look?: GivingLook; inert?: boolean; headingLevel?: 2 | 3 | 4;
  /** The page's own report route (link in bio: `/l/{handle}/report`). Omitted in previews: no Report button. */
  reportUrl?: string;
}) {
  const t = useTranslations("WaysToGive"), id = useId();
  const [open, setOpen] = useState<GivingPublicMethod | null>(null);
  if (!methods.length) return null;
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";
  const tiles = look === "tiles";

  function item(method: GivingPublicMethod) {
    const body = tiles
      ? <><GivingTile kind={method.kind} size="lg" /><span className="text-[13px] font-medium break-words">{t(`kinds.${method.kind}`)}</span></>
      : <GivingRowBody method={method} />;
    const shared = { className: tiles ? "flex min-h-11 w-full flex-col items-center gap-1.5 rounded-xl p-1 text-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      : "flex min-h-[66px] w-full items-center gap-3 px-3.5 py-2.5 outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" };
    const name = method.label === t(`kinds.${method.kind}`) ? undefined : t("public.methodName", { platform: t(`kinds.${method.kind}`), label: method.label });
    const href = givingHref(method);
    return href
      ? <a {...shared} href={href} target="_blank" rel="noopener noreferrer" aria-label={tiles ? name : undefined} {...(inert ? { tabIndex: -1, onClick: (event: React.MouseEvent) => event.preventDefault() } : {})}>
        {body}<span className="sr-only">{t("public.newTab")}</span></a>
      : <button type="button" {...shared} aria-haspopup="dialog" aria-label={tiles ? name : undefined} tabIndex={inert ? -1 : undefined} onClick={() => { if (!inert) setOpen(method); }}>{body}</button>;
  }

  return <div className="w-full" data-ways-to-give>
    <Card role="region" aria-labelledby={`${id}-title`} className="gap-0 overflow-hidden rounded-[20px] py-0 text-start shadow-soft">
      <div className="px-4 pt-4 pb-1.5">
        <Heading id={`${id}-title`} className="text-lg font-semibold tracking-tight">{title || t("public.title")}</Heading>
        <p className="text-sm text-muted-foreground" data-giving-notice>{t("public.notice", { ministry: ministryName.trim() || t("public.theMinistry") })}</p>
      </div>
      <ul className={tiles ? "grid grid-cols-3 gap-x-2 gap-y-4 px-3.5 pt-3.5 pb-5" : "[&>li+li]:relative [&>li+li]:before:absolute [&>li+li]:before:inset-x-3.5 [&>li+li]:before:top-0 [&>li+li]:before:border-t [&>li+li]:before:border-border [&>li+li]:before:content-['']"}>
        {methods.map((method) => <li key={method.id} data-giving-method={method.kind}>{item(method)}</li>)}
      </ul>
    </Card>
    {reportUrl && !inert && <div className="flex justify-end"><ReportGiving url={reportUrl} /></div>}
    <GivingDetails method={open} onClose={() => setOpen(null)} />
  </div>;
}
