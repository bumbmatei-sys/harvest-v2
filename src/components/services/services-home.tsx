/** Harvest-owned composition of the shared builder header, phone drawer, colour tiles and installed shadcn parts (drawings approved 23 Dec 2026, U03-15). No new kit code. */
"use client";
import { DayTimeField } from "@/components/day-time-field";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Ellipsis, Plus, Repeat, Trash2 } from "lucide-react";
import { BuilderChoices, BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOnce } from "@/hooks/use-once";
import { useRequest } from "@/hooks/use-request";
import { partTimes } from "@/lib/service-order";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-input";
import type { ServiceList } from "@/server/services";
import { useServiceTime } from "./service-time";

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const row = "flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";

function DateTile({ at, next }: { at: string; next?: boolean }) {
  const time = useServiceTime();
  return <span aria-hidden="true" className={next ? "grid size-13 shrink-0 place-content-center rounded-2xl bg-primary text-center text-primary-foreground" : "grid size-13 shrink-0 place-content-center rounded-2xl bg-muted text-center"}>
    <span className="text-xs font-semibold uppercase">{time.day(at, { month: "short" })}</span><span className="text-xl leading-none font-bold">{time.day(at, { day: "numeric" })}</span>
  </span>;
}

/** The next service, the ones coming up and the saved orders; New service starts empty, from a saved order or from the last one. */
export function ServicesHome({ tenantId, ministry, list }: { tenantId: string; ministry: string; list: ServiceList }) {
  const t = useTranslations("Services"), common = useTranslations("ComponentsAppShell"), time = useServiceTime(), request = useRequest(), router = useRouter();
  const once = useOnce(), errors = useTranslations("SaveAnswer");
  const [adding, setAdding] = useState(false), [title, setTitle] = useState(""), [when, setWhen] = useState(""), [from, setFrom] = useState("");
  const [menu, setMenu] = useState<ServiceList["orders"][number] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const base = `/workspaces/${tenantId}/services`;
  const [next, ...later] = list.coming;
  const last = next ?? list.past[0];
  const starts = fromZonedInput(when, time.zone);

  /** The next Sunday with no service yet, at the last service's time (10:00 before there is one): Create works with one tap. */
  function nextFree() {
    const at = last ? toZonedInput(last.startsAt, time.zone).slice(11) : "10:00";
    const taken = new Set(list.coming.map((item) => toZonedInput(item.startsAt, time.zone).slice(0, 10)));
    const now = toZonedInput(new Date().toISOString(), time.zone), day = new Date(`${now.slice(0, 10)}T12:00:00Z`);
    for (let tries = 0; tries < 370; tries++, day.setUTCDate(day.getUTCDate() + 1)) {
      const date = day.toISOString().slice(0, 10);
      if (day.getUTCDay() === 0 && !taken.has(date) && `${date}T${at}` > now) return `${date}T${at}`;
    }
    return "";
  }
  function open(order?: string) { setError(""); setTitle(last?.title ?? t("defaultTitle")); setWhen(nextFree()); setFrom(order ? `order:${order}` : last ? `service:${last.id}` : "empty"); setAdding(true); }
  async function create() {
    if (!title.trim() || !starts) { setError(t("needTitleAndTime")); return; }
    setBusy(true); setError("");
    const [kind, id] = from.split(":");
    const body = { title: title.trim(), startsAt: starts, from: kind === "order" ? { orderId: id } : kind === "service" ? { serviceId: id } : null };
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/services`, { method: "POST", headers: { "Idempotency-Key": once.key(body) }, body });
    if (!result.ok) { setBusy(false); setError(once.answered(result) ? errors("maybeSavedSafe") : result.error); return; }
    once.answered(result);
    router.push(`${base}/${result.data.id}`);
  }
  async function removeOrder(id: string) {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/service-orders/${id}`, { method: "DELETE" });
    setBusy(false); setMenu(null);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }

  const summary = (item: ServiceList["coming"][number]) => [time.clock(item.startsAt), item.parts ? t("parts", { count: item.parts }) : t("noOrder")].join(", ");
  const list_ = (items: ServiceList["coming"], heading: string, id: string) => items.length > 0 && <section aria-labelledby={id} className="flex flex-col gap-2">
    <h2 id={id} className="px-1 text-sm font-semibold">{heading}</h2>
    <ul className={card}>{items.map((item) => <li key={item.id} className="flex border-b border-[var(--hv-row-line)] last:border-b-0">
      <Link href={`${base}/${item.id}`} prefetch={false} className={row} data-service-row="">
        <DateTile at={item.startsAt} />
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{item.title}</span><span className="block truncate text-xs text-muted-foreground">{summary(item)}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      </Link>
    </li>)}</ul>
  </section>;
  const newButton = (className: string) => <Button type="button" data-round="" className={className} onClick={() => open()} data-service-new=""><Plus aria-hidden="true" />{t("new")}</Button>;

  return <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 pb-28 lg:p-6" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list" data-services="">
    <div className="contents lg:hidden"><BuilderHeader title={t("title")} savedNote={ministry} backHref={`/workspaces/${tenantId}/home`} /></div>
    <div className="hidden items-center justify-between gap-3 lg:flex">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>{newButton("h-11 rounded-full px-6 font-semibold")}
    </div>
    {error && !adding && <p role="alert" className="text-sm text-destructive">{error}</p>}

    {next && <section aria-labelledby="services-next" className="flex flex-col gap-2">
      <h2 id="services-next" className="px-1 text-sm font-semibold">{t("next")}</h2>
      <Link href={`${base}/${next.id}`} prefetch={false} className={`${card} flex items-center gap-4 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} data-service-next="">
        <DateTile at={next.startsAt} next />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-bold">{next.title}</span>
          <span className="block truncate text-sm text-muted-foreground">{next.parts ? t("range", { start: time.clock(next.startsAt), end: time.clock(partTimes(next.startsAt, [{ minutes: next.minutes }]).ends) }) : summary(next)}</span>
        </span>
      </Link>
    </section>}
    {list_(later, t("comingUp"), "services-coming")}
    {list_(list.past, t("earlier"), "services-past")}

    {list.orders.length > 0 && <section aria-labelledby="services-orders" className="flex flex-col gap-2">
      <h2 id="services-orders" className="px-1 text-sm font-semibold">{t("readyToReuse")}</h2>
      <ul className={card}>{list.orders.map((order) => <li key={order.id} className="flex items-center border-b border-[var(--hv-row-line)] last:border-b-0">
        <button type="button" className={row} onClick={() => open(order.id)} data-service-order="">
          <AppTile app={{ icon: Repeat, tone: "violet" }} className="size-9" />
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{order.name}</span><span className="block truncate text-xs text-muted-foreground">{[t("parts", { count: order.parts }), t("minutes", { count: order.minutes })].join(", ")}</span></span>
        </button>
        <button type="button" aria-label={t("actionsFor", { title: order.name })} onClick={() => setMenu(order)} className="me-1 flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
      </li>)}</ul>
    </section>}

    {list.coming.length + list.past.length + list.orders.length === 0 && <EmptyState icon={CalendarDays} illustration="emptyList" headingLevel={2} title={t("empty")} action={newButton("max-lg:hidden h-11 rounded-full px-6 font-semibold")} />}

    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--hv-row-line)] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden">{newButton(builderMainButton)}</div>

    <PhoneSheet open={adding} onOpenChange={(value) => { setAdding(value); if (!value) once.closed(() => router.refresh()); }}>
      <PhoneSheetContent fit title={t("new")} closeLabel={common("phoneBack")} className="overflow-y-auto" data-service-new-drawer="">
        <form className={"flex flex-col gap-4 " + builderFields} onSubmit={(event) => { event.preventDefault(); if (!busy) void create(); }}>
          <Label className="flex flex-col items-stretch gap-2">{t("name")}<Input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} /></Label>
          <DayTimeField id="service-new-starts" label={t("starts")} value={when} onChange={setWhen} />
          {(last || list.orders.length > 0) && <div className="flex flex-col gap-2"><span aria-hidden="true" className="text-sm font-medium">{t("startFrom")}</span><BuilderChoices id="service-from" label={t("startFrom")} value={from} onChange={setFrom} options={[
            { value: "empty", label: t("fromEmpty") },
            ...(last ? [{ value: `service:${last.id}`, label: t("fromLast"), hint: last.title }] : []),
            ...list.orders.map((order) => ({ value: `order:${order.id}`, label: order.name, hint: t("parts", { count: order.parts }) })),
          ]} /></div>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" data-round="" className={builderMainButton} disabled={busy}>{t("create")}</Button>
        </form>
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={Boolean(menu)} onOpenChange={(value) => { if (!value) setMenu(null); }}>
      {menu && <PhoneSheetContent fit title={menu.name} closeLabel={common("phoneBack")}>
        <Button type="button" variant="ghost" data-round="" className="h-14 w-full justify-start gap-3 px-0 text-destructive" disabled={busy} onClick={() => void removeOrder(menu.id)}><Trash2 aria-hidden="true" />{t("removeOrder")}</Button>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
