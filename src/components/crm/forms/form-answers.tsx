/** Harvest-owned: a form's answers, the list and one answer. No kit code; composed from the phone editor header, the shared chips, cards, empty state and "Next step" form (notes in docs/ui-sources). */
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, ChevronRight, Download, Plus, Search, User } from "lucide-react";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { InitialsCircle } from "@/components/initials-circle";
import { NextStepForm } from "@/components/next-step/next-step";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { downloadOnClick } from "@/lib/download";

const screen = "mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3.5 lg:pb-6";
/** Rows with a line between them that stops short of the card's edges. */
const row = "relative flex min-h-16 w-full min-w-0 items-center gap-3 not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border not-last:after:content-[''] px-4 py-2 text-start outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

const tile = "flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--hv-tile-fg)]";

export type AnswerRow = { id: string; name: string | null; line: string; when: string };

export function FormAnswersList({ tenantId, formId, title, count, rows, older, nextCursor, q, week }: { tenantId: string; formId: string; title: string; count: number; rows: AnswerRow[]; /** A later page is open. */ older: boolean; nextCursor: string | null; q: string; week: boolean }) {
  const t = useTranslations("FormAnswers");
  const router = useRouter();
  const [query, setQuery] = useState(q);
  const form = `/workspaces/${tenantId}/crm/forms/${formId}`, base = `${form}/answers`;
  const file = `/api/workspaces/${tenantId}/crm/forms/${formId}/responses?format=csv`;
  // The server searches every kept answer; the address follows what is typed and chosen.
  const address = (next: { q?: string; week?: boolean; cursor?: string }) => {
    const params = new URLSearchParams();
    if (next.q) params.set("q", next.q);
    if (next.week) params.set("week", "1");
    if (next.cursor) params.set("cursor", next.cursor);
    return params.size ? `${base}?${params}` : base;
  };
  // The same shortening the page does, or a longer text would never match it and the page would read itself again and again.
  const wanted = query.trim().slice(0, 100).trim();
  useEffect(() => {
    if (wanted === q) return;
    const timer = setTimeout(() => router.replace(address({ q: wanted, week }), { scroll: false }), 300);
    return () => clearTimeout(timer);
  });
  const choose = (next: boolean) => router.replace(address({ q: wanted, week: next }), { scroll: false });
  return <div className={screen} data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list" data-form-answers="">
    <div className="lg:hidden">
      <BuilderHeader title={title} status={t("count", { count })} backHref={form}
        menu={count > 0 ? <PhoneRoundButton asChild label={t("export")}><a href={file} download onClick={downloadOnClick} data-answers-export=""><Download aria-hidden="true" className="size-5" /></a></PhoneRoundButton> : undefined} />
    </div>
    <div className="max-lg:hidden"><Button asChild variant="ghost" className="-ms-3 min-h-11"><Link href={form} prefetch={false}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" />{t("backToForm")}</Link></Button></div>
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <div className="min-w-0"><h1 className="truncate text-2xl font-semibold">{title}</h1>
        <p data-phone-keep="" className="text-sm text-muted-foreground">{t("count", { count })}</p></div>
      {count > 0 && <Button asChild variant="outline" data-round="" className="min-h-11 rounded-full"><a href={file} download onClick={downloadOnClick} data-answers-export=""><Download aria-hidden="true" />{t("export")}</a></Button>}
    </header>
    {count === 0 ? <EmptyState icon={User} illustration="emptyList" title={t("empty")} /> : <>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="h-12 rounded-full bg-card ps-11 shadow-soft" />
      </div>
      <ChipRow label={t("show")} labelHidden className="mx-0 px-0" chips={[{ id: "all", label: t("all"), active: !week, onSelect: () => choose(false) }, { id: "week", label: t("week"), active: week, onSelect: () => choose(true) }]} />
      {rows.length === 0 ? <EmptyState icon={Search} size="compact" title={t("noMatch")} /> : <Card className="gap-0 overflow-hidden p-0">
        <ul>{rows.map((item) => <li key={item.id} className="relative not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border not-last:after:content-['']">
          <Link href={`${base}/${item.id}`} prefetch={false} data-answer-row={item.id} className={row}>
            <InitialsCircle name={item.name ?? "?"}>{item.name ? undefined : <User className="size-4" />}</InitialsCircle>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{item.name ?? t("removed")}</span>{item.line && <span className="block truncate text-sm text-muted-foreground">{item.line}</span>}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{item.when}</span>
          </Link>
        </li>)}</ul>
      </Card>}
      {(older || nextCursor) && <div className="flex flex-wrap justify-center gap-2">
        {older && <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={address({ q, week })} prefetch={false}>{t("newest")}</Link></Button>}
        {nextCursor && <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={address({ q, week, cursor: nextCursor })} prefetch={false}>{t("older")}</Link></Button>}
      </div>}
    </>}
  </div>;
}

export function FormAnswerView({ tenantId, formId, contactId, name, sent, pairs, personSince, keptUntil, canFollowUp }: {
  tenantId: string; formId: string; contactId: string; /** Null once the person was erased. */ name: string | null; sent: string; pairs: { id: string; label: string; value: string }[]; personSince: string | null; keptUntil: string; canFollowUp: boolean;
}) {
  const t = useTranslations("FormAnswers");
  const [following, setFollowing] = useState(false);
  const back = `/workspaces/${tenantId}/crm/forms/${formId}/answers`, shown = name ?? t("removed");
  return <div className={screen} data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list" data-form-answer="">
    <div className="lg:hidden"><BuilderHeader title={shown} status={sent} backHref={back} /></div>
    <div className="max-lg:hidden"><Button asChild variant="ghost" className="-ms-3 min-h-11"><Link href={back} prefetch={false}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" />{t("backToAnswers")}</Link></Button></div>
    <header className="max-lg:hidden"><h1 className="text-2xl font-semibold break-words">{shown}</h1>
      <p data-phone-keep="" className="text-sm text-muted-foreground">{sent}</p></header>
    <Card className="gap-0 p-0">
      <dl>{pairs.map((pair) => <div key={pair.id} className="relative px-4 py-3 not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border not-last:after:content-['']">
        <dt className="text-xs text-muted-foreground break-words">{pair.label}</dt><dd className="mt-0.5 text-[15px] break-words whitespace-pre-line">{pair.value}</dd>
      </div>)}</dl>
    </Card>
    {name && <Card className="gap-0 overflow-hidden p-0">
      <Link href={`/workspaces/${tenantId}/crm/people/${contactId}`} prefetch={false} className={row} data-answer-person="">
        <span aria-hidden="true" className={cn(tile, "bg-[var(--hv-tile-blue)]")}><User className="size-5" /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{name}</span>{personSince && <span className="block truncate text-sm text-muted-foreground">{personSince}</span>}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      </Link>
      {canFollowUp && <button type="button" onClick={() => setFollowing(true)} className={row} data-answer-follow-up="">
        <span aria-hidden="true" className={cn(tile, "bg-[var(--hv-tile-orange)]")}><Plus className="size-5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{t("followUp")}</span><span className="block truncate text-sm text-muted-foreground">{t("followUpHint")}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      </button>}
    </Card>}
    <p data-phone-keep="" className="text-center text-xs text-muted-foreground">{t("keptUntil", { date: keptUntil })}</p>
    {following && name && <NextStepForm tenantId={tenantId} action={{ label: "followUp", kind: "followUp", person: { id: contactId, label: name } }} onClose={() => setFollowing(false)} />}
  </div>;
}
