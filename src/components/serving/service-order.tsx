/** Harvest-owned composition of the phone drawer, the services' colour tiles and installed shadcn parts: one shared service as someone on its team sees it (U03-15). No new kit code. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ListMusic } from "lucide-react";
import { useClockLocale } from "@/components/crm/ministry-time-zone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { partLook } from "@/components/services/part-look";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import { formatClock } from "@/lib/clock";
import { partTimes } from "@/lib/service-order";
import { cn } from "@/lib/utils";
import type { VolunteerService } from "@/server/serving";

export function ServiceOrder({ ministryId, serviceId }: { ministryId: string; serviceId: string }) {
  const t = useTranslations("ServingInvites"), common = useTranslations("ComponentsAppShell"), format = useFormatter(), locale = useClockLocale(), request = useRequest();
  const [open, setOpen] = useState(false), [data, setData] = useState<VolunteerService | null>(null), [error, setError] = useState("");
  async function show(next: boolean) {
    setOpen(next);
    if (!next) return;
    setError("");
    const result = await request<VolunteerService>(`/api/account/serving/services/${serviceId}?ministry=${ministryId}`, { method: "GET" });
    if (result.ok) setData(result.data); else { setData(null); setError(result.error); }
  }
  // Everything is read on the ministry's own clock.
  const clock = (at: Date) => formatClock(at, locale, data!.timeZone);
  const starts = data ? partTimes(data.startsAt, data.parts).starts : [];
  return <PhoneSheet open={open} onOpenChange={(next) => void show(next)}>
    <PhoneSheetTrigger asChild><Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" data-serving-order=""><ListMusic aria-hidden="true" />{t("order")}</Button></PhoneSheetTrigger>
    <PhoneSheetContent fit title={data?.title ?? t("order")} closeLabel={common("phoneBack")} className="overflow-y-auto" data-serving-service="">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {data && <div className="flex flex-col gap-4">
        <p className="text-center text-sm text-muted-foreground">{[format.dateTime(new Date(data.startsAt), { weekday: "long", day: "numeric", month: "long", timeZone: data.timeZone }), clock(new Date(data.startsAt))].join(", ")}
          {data.arriveMinutes ? <span className="block font-medium text-foreground">{t("arriveAt", { time: clock(new Date(Date.parse(data.startsAt) - data.arriveMinutes * 60_000)) })}</span> : null}</p>
        {data.parts.length > 0 && <ol aria-label={t("order")} className="overflow-hidden rounded-2xl border bg-card">{data.parts.map((part, index) => <li key={index} className={cn("flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0", part.mine && "bg-selected")} data-serving-part={part.mine ? "mine" : ""}>
          <span className="w-16 shrink-0 pt-2 text-sm font-semibold whitespace-nowrap tabular-nums text-muted-foreground">{clock(starts[index]!)}</span>
          <AppTile app={partLook[part.kind]} className="size-9" />
          <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium break-words">{part.title}</span>
            <span className="block text-xs text-muted-foreground">{[part.who, part.songKey ? t("inKey", { key: part.songKey }) : "", t("minutes", { count: part.minutes })].filter(Boolean).join(", ")}</span>
            {part.note && <span className="mt-1 block text-sm break-words whitespace-pre-wrap">{part.note}</span>}</span>
        </li>)}</ol>}
        {data.teams.length > 0 && <div className="flex flex-col gap-2"><h3 className="text-sm font-semibold">{t("whoServes")}</h3>
          <ul className="overflow-hidden rounded-2xl border bg-card">{data.teams.map((team) => <li key={team.team} className="border-b px-3 py-2.5 last:border-b-0" data-serving-service-team={team.team}>
            <span className="block text-sm font-semibold">{team.team}</span>
            <span className="block text-sm text-muted-foreground">{[...team.names, team.count > team.names.length ? t("others", { count: team.count - team.names.length }) : ""].filter(Boolean).join(", ")}</span>
          </li>)}</ul></div>}
      </div>}
    </PhoneSheetContent>
  </PhoneSheet>;
}
