/** The booking block's controls: its title, which meetings it shows and how it looks. Drawn after docs/design/reference/booking (block). */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { kindLook } from "@/components/bookings/kind-look";
import { Lines, Tile, bookingCard, rowBody, rowLine } from "@/components/bookings/row";
import { bioLimits, type BioBlock } from "@/lib/link-in-bio";
import type { PublicHost } from "@/lib/booking";
import { cn } from "@/lib/utils";

type Block = Extract<BioBlock, { type: "booking" }>;

export function BookingBlockFields({ block, tenantId, hosts, onChange, beforeLeaving }: {
  block: Block; tenantId: string; hosts: PublicHost[]; onChange: (patch: Partial<Block>) => void; beforeLeaving: (href: string) => Promise<boolean>;
}) {
  const t = useTranslations("LinkInBio.blocks"), v = useTranslations("Booking.visitor"), router = useRouter();
  const all = hosts.flatMap((host) => host.kinds), chosen = block.kinds.length ? block.kinds : all.map((kind) => kind.id);
  const toggle = (id: string, on: boolean) => {
    const next = on ? [...chosen, id] : chosen.filter((other) => other !== id);
    // Everything ticked is "all", so a meeting made later shows too.
    onChange({ kinds: all.every((kind) => next.includes(kind.id)) || !next.length ? [] : next });
  };
  const create = async () => { const href = `/workspaces/${tenantId}/bookings/meetings/new`; if (await beforeLeaving(href)) router.push(href); };
  return <div className="space-y-4">
    <Field><FieldLabel htmlFor={`booking-title-${block.id}`}>{t("bookingTitle")}</FieldLabel><Input id={`booking-title-${block.id}`} className="min-h-11" value={block.title} placeholder={hosts.length === 1 && hosts[0].name ? v("meetWith", { name: hosts[0].name }) : v("book")} maxLength={bioLimits.messageTitle} onChange={(event) => onChange({ title: event.target.value })} /></Field>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("bookingShow")}</legend>
      <ul className={cn(bookingCard, "border shadow-none!")}>{all.map((kind) => <li key={kind.id} className={rowLine}>
        <label className={rowBody}><Tile {...kindLook[kind.place]} /><Lines title={kind.name} line={v("minutes", { minutes: kind.minutes })} />
          <Checkbox checked={chosen.includes(kind.id)} onCheckedChange={(on) => toggle(kind.id, on === true)} aria-label={kind.name} /></label></li>)}
        <li className={rowLine}><button type="button" className={cn(rowBody, "font-semibold text-primary")} onClick={() => void create()}>
          <span aria-hidden="true" className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-primary/10"><Plus className="size-[19px]" /></span>{t("bookingNew")}</button></li>
      </ul>
    </fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("bookingLooks")}</legend>
      <div role="radiogroup" aria-label={t("bookingLooks")} className="grid grid-cols-2 gap-2">{(["list", "button"] as const).map((look) => {
        const on = (block.look ?? "list") === look;
        return <button key={look} type="button" role="radio" aria-checked={on} onClick={() => onChange({ look })}
          className={cn("flex min-h-[106px] flex-col justify-end gap-2.5 rounded-2xl border-2 border-transparent bg-muted p-2.5 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", on && "border-primary bg-primary/10")}>
          {/* The look in small: three rows, or one large button. */}
          <span aria-hidden="true" className="flex flex-1 flex-col justify-center gap-1.5">{look === "list" ? [0, 1, 2].map((n) => <span key={n} className="h-3 rounded bg-card shadow-soft" />) : <span className="h-11 rounded-md bg-card shadow-soft" />}</span>
          {t(look === "list" ? "bookingList" : "bookingButton")}</button>;
      })}</div>
    </fieldset>
  </div>;
}
