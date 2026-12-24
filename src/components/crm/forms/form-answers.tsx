/** Harvest-owned: a form's answers, the list and one answer. No kit code; composed from the phone editor header, the shared chips, cards, empty state and "Next step" form (notes in docs/ui-sources). */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, Download, Plus, Search, User } from "lucide-react";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { NextStepForm } from "@/components/next-step/next-step";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { seriesIndex } from "@/lib/personal-home";
import { initialsOf } from "@/lib/public-ministry";
import { cn } from "@/lib/utils";

const screen = "mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3.5 pb-28 lg:pb-6";
const row = "flex min-h-16 min-w-0 items-center gap-3 border-b px-4 py-2 text-start outline-none last:border-b-0 hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

function Circle({ name, children }: { name: string; children?: React.ReactNode }) {
  const tone = sectionAccentClasses[sectionAccent(seriesIndex(name))];
  return <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-foreground", tone.soft)}>{children ?? initialsOf(name)}</span>;
}

export type AnswerRow = { id: string; name: string | null; line: string; when: string; thisWeek: boolean };

export function FormAnswersList({ tenantId, formId, title, count, rows, older, nextCursor }: { tenantId: string; formId: string; title: string; count: number; rows: AnswerRow[]; /** A later page is open. */ older: boolean; nextCursor: string | null }) {
  const t = useTranslations("FormAnswers");
  const [query, setQuery] = useState(""), [week, setWeek] = useState(false);
  const form = `/workspaces/${tenantId}/crm/forms/${formId}`, base = `${form}/answers`;
  const file = `/api/workspaces/${tenantId}/crm/forms/${formId}/responses?format=csv`;
  const needle = query.trim().toLocaleLowerCase();
  const shown = rows.filter((item) => (!week || item.thisWeek) && (!needle || `${item.name ?? ""} ${item.line}`.toLocaleLowerCase().includes(needle)));
  return <div className={screen} data-phone-fullscreen="" data-builder-screen="" data-form-answers="">
    <div className="lg:hidden">
      <BuilderHeader title={title} status={t("count", { count })} backHref={form}
        menu={count > 0 ? <PhoneRoundButton asChild label={t("export")}><a href={file} download data-answers-export=""><Download aria-hidden="true" className="size-5" /></a></PhoneRoundButton> : undefined} />
    </div>
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <div className="min-w-0"><h1 className="truncate text-2xl font-semibold">{title}</h1>
        <p data-phone-keep="" className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"><Link href={form} className="inline-flex min-h-11 items-center underline underline-offset-4">{t("backToForm")}</Link><span>{t("count", { count })}</span></p></div>
      {count > 0 && <Button asChild variant="outline" className="min-h-11"><a href={file} download data-answers-export=""><Download aria-hidden="true" />{t("export")}</a></Button>}
    </header>
    {count === 0 ? <EmptyState icon={User} illustration="emptyList" title={t("empty")} /> : <>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="h-12 rounded-full bg-card ps-11 shadow-soft" />
      </div>
      <ChipRow label={t("show")} labelHidden className="mx-0 px-0" chips={[{ id: "all", label: t("all"), active: !week, onSelect: () => setWeek(false) }, { id: "week", label: t("week"), active: week, onSelect: () => setWeek(true) }]} />
      {shown.length === 0 ? <EmptyState icon={Search} size="compact" title={t("noMatch")} /> : <Card className="gap-0 overflow-hidden p-0">
        <ul>{shown.map((item) => <li key={item.id} className="border-b last:border-b-0">
          <Link href={`${base}/${item.id}`} prefetch={false} data-answer-row={item.id} className={cn(row, "border-b-0")}>
            <Circle name={item.name ?? "?"}>{item.name ? undefined : <User className="size-4" />}</Circle>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{item.name ?? t("removed")}</span>{item.line && <span className="block truncate text-sm text-muted-foreground">{item.line}</span>}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{item.when}</span>
          </Link>
        </li>)}</ul>
      </Card>}
      {(older || nextCursor) && <div className="flex flex-wrap justify-center gap-2">
        {older && <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={base} prefetch={false}>{t("newest")}</Link></Button>}
        {nextCursor && <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={`${base}?cursor=${encodeURIComponent(nextCursor)}`} prefetch={false}>{t("older")}</Link></Button>}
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
  return <div className={screen} data-phone-fullscreen="" data-builder-screen="" data-form-answer="">
    <div className="lg:hidden"><BuilderHeader title={shown} status={sent} backHref={back} /></div>
    <header className="max-lg:hidden"><h1 className="text-2xl font-semibold break-words">{shown}</h1>
      <p data-phone-keep="" className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"><Link href={back} className="inline-flex min-h-11 items-center underline underline-offset-4">{t("backToAnswers")}</Link><span>{sent}</span></p></header>
    <Card className="gap-0 p-0">
      <dl>{pairs.map((pair) => <div key={pair.id} className="border-b px-4 py-3 last:border-b-0">
        <dt className="text-xs text-muted-foreground break-words">{pair.label}</dt><dd className="mt-0.5 text-[15px] break-words whitespace-pre-line">{pair.value}</dd>
      </div>)}</dl>
    </Card>
    {name && <Card className="gap-0 overflow-hidden p-0">
      <Link href={`/workspaces/${tenantId}/crm/people/${contactId}`} prefetch={false} className={row} data-answer-person="">
        <Circle name={name}><User className="size-4" /></Circle>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{name}</span>{personSince && <span className="block truncate text-sm text-muted-foreground">{personSince}</span>}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      </Link>
      {canFollowUp && <button type="button" onClick={() => setFollowing(true)} className={row} data-answer-follow-up="">
        <Circle name={t("followUp")}><Plus className="size-4" /></Circle>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{t("followUp")}</span><span className="block truncate text-sm text-muted-foreground">{t("followUpHint")}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      </button>}
    </Card>}
    <p data-phone-keep="" className="text-center text-xs text-muted-foreground">{t("keptUntil", { date: keptUntil })}</p>
    {following && name && <NextStepForm tenantId={tenantId} action={{ label: "followUp", kind: "followUp", person: { id: contactId, label: name } }} onClose={() => setFollowing(false)} />}
  </div>;
}
