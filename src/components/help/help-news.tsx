"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Illustration } from "@/components/illustration/illustration";
import { isIllustrationName } from "@/components/illustration/illustrations";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import type { HelpNews, KnownIssue } from "@/lib/help";
import { helpCard, Tile, useDay } from "./help-parts";

function useList<T>(path: string) {
  const request = useRequest(), [data, setData] = useState<T | null>(null), [error, setError] = useState("");
  useEffect(() => { let live = true; void request<T>(path, { method: "GET" }).then((r) => { if (!live) return; if (r.ok) setData(r.data); else setError(r.error); }); return () => { live = false; }; }, [path, request]);
  return { data, setData, error, setError, request };
}
const problem = (error: string) => <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>;
const loading = <p className="flex justify-center py-10"><Spinner decorative size="sm" /></p>;

/** "What's new": the pieces with a drawing as cards, the smaller ones as rows under "Also better". */
export function HelpWhatsNew() {
  const t = useTranslations("Help"), { data, error } = useList<HelpNews[]>("/api/help/news");
  if (error) return problem(error);
  if (!data) return loading;
  if (!data.length) return <EmptyState illustration="emptyList" title={t("noNews")} headingLevel={3} />;
  const cards = data.filter((item) => item.picture && isIllustrationName(item.picture)), rows = data.filter((item) => !cards.includes(item));
  return <div className="space-y-3" data-help-news="">
    {cards.map((item) => <article key={item.id} className={`p-4 ${helpCard}`}>
      {item.picture && isIllustrationName(item.picture) && <div className="flex justify-center py-2"><Illustration name={item.picture} size="lg" /></div>}
      <h3 className="text-xl font-semibold">{item.title}</h3>{item.body && <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>}
    </article>)}
    {rows.length > 0 && <section className="space-y-2">{cards.length > 0 && <h3 className="px-1 text-sm text-muted-foreground">{t("alsoBetter")}</h3>}
      <ul className={`m-0 list-none divide-y px-4 py-0 ${helpCard}`}>{rows.map((item) => <li key={item.id} className="flex min-h-16 items-center gap-3 py-2">
        <Tile icon={Sparkles} tone="green" /><span className="min-w-0"><span className="block font-semibold">{item.title}</span>{item.body && <span className="block text-sm text-muted-foreground">{item.body}</span>}</span></li>)}</ul></section>}
  </div>;
}

/** "Known issues": what Harvest is working on, with "me too", and what was fixed lately. */
export function HelpKnownIssues({ onReport }: { onReport: () => void }) {
  const t = useTranslations("Help"), day = useDay(), { data, setData, error, setError, request } = useList<KnownIssue[]>("/api/help/issues"), [busy, setBusy] = useState("");
  if (!data) return error ? problem(error) : loading;
  const open = data.filter((issue) => issue.state !== "fixed"), fixed = data.filter((issue) => issue.state === "fixed");
  async function meToo(issue: KnownIssue) {
    setBusy(issue.id); setError("");
    const r = await request<KnownIssue[]>(`/api/help/issues/${issue.id}/me-too`, { method: issue.mine ? "DELETE" : "PUT" });
    setBusy("");
    if (r.ok) setData(r.data); else setError(r.error);
  }
  return <div className="space-y-4" data-help-issues="">
    {error && problem(error)}
    {!open.length && <div className="flex flex-col items-center gap-3 py-8 text-center">
      <Illustration name="helpAllWell" size="lg" /><h3 className="text-2xl font-semibold">{t("allWell")}</h3><p className="text-muted-foreground">{t("noIssues")}</p>
      <Button type="button" className="h-12 w-full max-w-xs rounded-full" onClick={onReport}>{t("report")}</Button></div>}
    {open.length > 0 && <section className="space-y-2"><h3 className="px-1 text-sm text-muted-foreground">{t("states.working")}</h3>
      {open.map((issue) => <article key={issue.id} className={`space-y-2 p-4 ${helpCard}`} data-help-issue="">
        <p className="inline-flex rounded-full bg-[var(--initials-orange-bg)] px-2.5 py-1 text-[13px] font-medium text-[var(--initials-orange)]">{t("since", { day: day(issue.since) })}</p>
        <h4 className="text-lg font-semibold">{issue.title}</h4>{issue.body && <p className="text-sm text-muted-foreground">{issue.body}</p>}
        <Button type="button" variant={issue.mine ? "outline" : "secondary"} aria-pressed={issue.mine} className="h-12 w-full rounded-full" disabled={busy === issue.id} onClick={() => void meToo(issue)}>
          {issue.mine && <Check aria-hidden="true" />}{t("meToo")}</Button>
      </article>)}</section>}
    {fixed.length > 0 && <section className="space-y-2"><h3 className="px-1 text-sm text-muted-foreground">{t("fixedLately")}</h3>
      <ul className={`m-0 list-none divide-y px-3 py-0 ${helpCard}`}>{fixed.map((issue) => <li key={issue.id} className="flex min-h-16 items-center gap-3 py-2">
        <Tile icon={Check} tone="green" /><span className="min-w-0"><span className="block font-semibold">{issue.title}</span><span className="block text-sm text-muted-foreground">{day(issue.updatedAt)}</span></span></li>)}</ul></section>}
  </div>;
}
