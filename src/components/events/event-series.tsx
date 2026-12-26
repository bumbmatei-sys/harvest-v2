/** Repeating events (U07): the repeat fields, the "which dates?" question and the list of dates. Composed from shadcn `src/components/ui` only; docs/ui-sources. */
"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PhoneDrawer } from "@/components/phone-drawer";
import { StatusBadge } from "@/components/status-badge";
import { phaseTone } from "@/components/events/event-card";
import { useCrmRequest } from "@/components/crm/request";
import { useIsMobile } from "@/hooks/use-mobile";
import { joinParts } from "@/lib/social/join";
import { tapArea } from "@/lib/tap-area";
import { latestUntil, monthlyParts, seriesFrequencies, type SeriesFrequency } from "@/lib/event-series";
import { formatDay, formatTime } from "@/lib/event-view";
import type { SeriesImpact, SeriesInfo } from "@/server/events";

/** How it repeats, and until when (empty: no end). A series keeps its rule, so only the end date can change afterwards. */
export function RepeatFields({ frequency, until, startDay, series, disabled, invalid, onFrequency, onUntil }: {
  frequency: SeriesFrequency | ""; until: string; startDay: string; series: boolean; disabled: boolean; invalid: boolean;
  onFrequency: (value: SeriesFrequency | "") => void; onUntil: (value: string) => void;
}) {
  const t = useTranslations("Events.repeat"), locale = useLocale();
  const monthly = startDay ? monthlyParts(startDay, locale) : null;
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field><FieldLabel htmlFor="event-repeat">{t("field")}</FieldLabel>
      <NativeSelect id="event-repeat" className="min-h-11 w-full" value={frequency} disabled={disabled || series} onChange={(e) => onFrequency(e.target.value as SeriesFrequency | "")}>
        <option value="">{t("none")}</option>
        {monthly && seriesFrequencies.map((value) => <option key={value} value={value}>{t(value, monthly)}</option>)}
      </NativeSelect></Field>
    {frequency && <Field data-invalid={invalid || undefined}><FieldLabel htmlFor="event-until">{t("until")}</FieldLabel>
      <Input id="event-until" type="date" className="min-h-11" value={until} min={startDay || undefined} max={startDay ? latestUntil(startDay) : undefined}
        disabled={disabled} aria-invalid={invalid || undefined} onChange={(e) => onUntil(e.target.value)} />
      {invalid && <FieldError>{t("invalidUntil")}</FieldError>}</Field>}
  </div>;
}

export type SeriesScope = "one" | "following" | "all";
/**
 * Which dates a change is for: a bottom drawer on phones, a dialog on wider screens. The button sits right under the choices. For more than one date,
 * `onPreview` says what would happen first; anything cancelled, left alone, answered or staffed is shown before it is done.
 */
export function SeriesScopeSheet({ open, title, confirm, destructive = false, one, onClose, onPreview, onConfirm, field }: {
  /** Shown above the button, for a change that takes a few words with it. */ field?: React.ReactNode;
  open: boolean; title: string; confirm: string; destructive?: boolean; /** "This date" is offered. */ one: boolean;
  onClose: () => void; onPreview: (scope: SeriesScope) => Promise<SeriesImpact | null>; onConfirm: (scope: SeriesScope) => void;
}) {
  const phone = useIsMobile();
  const body = <ScopeChoice key={`${open}:${one}`} confirm={confirm} destructive={destructive} one={one} onPreview={onPreview} onConfirm={onConfirm} field={field} />;
  const close = (next: boolean) => { if (!next) onClose(); };
  if (phone) return <PhoneDrawer fit open={open} onOpenChange={close} title={title} data-series-scope="">
    <div className="px-4 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]">{body}</div></PhoneDrawer>;
  return <Dialog open={open} onOpenChange={close}><DialogContent aria-describedby={undefined} data-series-scope="" className="sm:max-w-sm">
    <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>{body}</DialogContent></Dialog>;
}

function ScopeChoice({ confirm, destructive, one, onPreview, onConfirm, field }: { confirm: string; destructive: boolean; one: boolean; field?: React.ReactNode;
  onPreview: (scope: SeriesScope) => Promise<SeriesImpact | null>; onConfirm: (scope: SeriesScope) => void }) {
  const t = useTranslations("Events.repeat"), locale = useLocale(), id = useId();
  const [scope, setScope] = useState<SeriesScope>(one ? "one" : "following");
  const [impact, setImpact] = useState<SeriesImpact | null>(null), [busy, setBusy] = useState(false);
  const choices = [...(one ? [{ value: "one", label: t("thisDate") }] : []), { value: "following", label: t("following") }, { value: "all", label: t("all") }] as const;
  async function go() {
    // Saving one date needs no question; cancelling it says first who answered.
    if (impact || (scope === "one" && !destructive)) { onConfirm(scope); return; }
    setBusy(true);
    const found = await onPreview(scope);
    setBusy(false);
    if (!found) return;
    const matters = scope === "one" ? found.answered || found.serving : found.cancels.length || found.keeps || found.answered || found.serving || found.moves.length;
    if (matters) setImpact(found);
    else onConfirm(scope);
  }
  const lines = impact ? scope === "one" ? [
    impact.people ? t("impactPeople", { count: impact.people }) : "", impact.serving ? t("impactServing", { count: impact.serving }) : "",
  ].filter(Boolean) : [
    impact.changes.length ? t("impactChanges", { count: impact.changes.length }) : "", impact.cancels.length ? t("impactCancels", { count: impact.cancels.length }) : "",
    impact.keeps ? t("impactKeeps", { count: impact.keeps }) : "", impact.answered ? t("impactAnswered", { count: impact.answered }) : "",
    impact.serving ? t("impactServing", { count: impact.serving }) : "",
  ].filter(Boolean) : [];
  return <div className="grid gap-4">
    <RadioGroup value={scope} onValueChange={(value) => { setScope(value as SeriesScope); setImpact(null); }} className="gap-1">
      {choices.map((choice) => <Label key={choice.value} htmlFor={`${id}-${choice.value}`} className="flex min-h-11 items-center gap-3">
        <RadioGroupItem id={`${id}-${choice.value}`} value={choice.value} className={tapArea.box} />{choice.label}</Label>)}
    </RadioGroup>
    {impact && <ul role="status" className="grid gap-1 text-sm" data-series-impact="">{lines.map((line) => <li key={line}>{line}</li>)}</ul>}
    {impact && impact.moves.length > 0 && <ul aria-label={t("newDates")} className="grid max-h-40 gap-1 overflow-y-auto text-sm text-muted-foreground" tabIndex={0} data-series-moves="">
      {impact.moves.map((move) => <li key={move.id}>{t("moved", { from: formatDay(move.from, move.timeZone, locale), to: formatDay(move.to, move.timeZone, locale) })}</li>)}
    </ul>}
    {field}
    <Button type="button" variant={destructive ? "destructive" : "default"} className="min-h-11 w-full" disabled={busy} onClick={() => void go()}>{confirm}</Button>
  </div>;
}

/** The dates of this event's series that have not ended, each opening its own editor. `revision` changes when a save may have changed them. */
export function SeriesDates({ endpoint, eventId, listHref, revision }: { endpoint: string; eventId: string; listHref: string; revision: number }) {
  const t = useTranslations("Events"), locale = useLocale(), request = useCrmRequest();
  const [info, setInfo] = useState<SeriesInfo | null>(null), [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    // Opening a series makes the dates that have come due, then lists them.
    void request(`${endpoint}/series`, { method: "PATCH", body: { action: "extend" } })
      .then(() => request<{ series: SeriesInfo | null }>(`${endpoint}/series`, { method: "GET" }))
      .then((result) => { if (live && result.ok) setInfo(result.data.series); });
    return () => { live = false; };
  }, [endpoint, revision, request]);
  if (!info) return null;
  // The next few, and the one open now; the rest on request.
  const shown = all ? info.dates : info.dates.filter((date, index) => index < 4 || date.id === eventId);
  return <section aria-labelledby="series-dates" className="grid gap-2" data-series-dates="">
    <h2 id="series-dates" className="text-sm font-medium">{t("repeat.dates")}</h2>
    <ul className="divide-y">{shown.map((date) => {
      return <li key={date.id}><Item size="sm" asChild className="min-h-11 rounded-none border-0 px-0 aria-[current=page]:font-semibold">
        <Link href={`${listHref}/${date.id}`} prefetch={false} aria-current={date.id === eventId ? "page" : undefined}>
          <ItemContent><ItemTitle className={date.status === "cancelled" ? "line-through" : undefined}>
            {joinParts([formatDay(date.startsAt, date.timeZone, locale), formatTime(date.startsAt, date.timeZone, locale)])}</ItemTitle></ItemContent>
          <ItemActions>
            {date.going > 0 && <span className="text-xs text-muted-foreground">{t("repeat.going", { count: date.going })}</span>}
            {date.changed && date.status !== "cancelled" && <StatusBadge tone="neutral" label={t("repeat.changed")} />}
            {date.status !== "published" && <StatusBadge tone={phaseTone(date.status === "cancelled" ? "cancelled" : "draft")} label={t(`phases.${date.status === "cancelled" ? "cancelled" : "draft"}`)} dot />}
          </ItemActions>
        </Link></Item></li>;
    })}</ul>
    {shown.length < info.dates.length && <Button type="button" variant="outline" className="min-h-11" onClick={() => setAll(true)}>{t("repeat.showAll")}</Button>}
  </section>;
}
