/** The booking block's controls: its title, which meetings it shows and how it looks. Drawn after docs/design/reference/booking (block). */
"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AppTile } from "@/components/phone-nav/app-dock";
import { kindLook } from "@/components/bookings/kind-look";
import { bookingCard } from "@/components/bookings/row";
import { bioLimits, type BioBlock } from "@/lib/link-in-bio";
import type { PublicHost } from "@/lib/booking";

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
    <Field><FieldLabel htmlFor={`booking-title-${block.id}`}>{t("bookingTitle")}</FieldLabel><Input id={`booking-title-${block.id}`} className="min-h-11" value={block.title} maxLength={bioLimits.messageTitle} onChange={(event) => onChange({ title: event.target.value })} /></Field>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("bookingShow")}</legend>
      <ul className={bookingCard}>{all.map((kind) => <li key={kind.id} className="border-b border-[var(--hv-row-line)] last:border-b-0">
        <label className="flex min-h-16 items-center gap-3 px-3.5"><AppTile app={kindLook[kind.place]} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{kind.name}</span><span className="block text-sm text-muted-foreground">{v(`kindLine.${kind.place}`, { minutes: kind.minutes })}</span></span>
          <Checkbox checked={chosen.includes(kind.id)} onCheckedChange={(on) => toggle(kind.id, on === true)} aria-label={kind.name} /></label></li>)}
        <li><Button type="button" variant="ghost" className="min-h-14 w-full justify-start text-primary" onClick={() => void create()}><Plus aria-hidden="true" />{t("bookingNew")}</Button></li>
      </ul>
    </fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("bookingLooks")}</legend>
      <div role="radiogroup" aria-label={t("bookingLooks")} className="grid grid-cols-2 gap-2">{(["list", "button"] as const).map((look) => <Button key={look} type="button" role="radio" aria-checked={(block.look ?? "list") === look}
        variant={(block.look ?? "list") === look ? "default" : "outline"} className="min-h-14 rounded-2xl" onClick={() => onChange({ look })}>{t(look === "list" ? "bookingList" : "bookingButton")}</Button>)}</div>
    </fieldset>
  </div>;
}
