"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { StaffInquiryReport, StaffMinisterReport } from "@/server/platform/minister-directory";
import { notify } from "@/lib/toast";

type Cursor = { after: string; afterAt: string } | null;

/** Open reports: minister profiles (take down or keep) and invitations (mark decided). Every action is audited by the database. */
export function StaffDirectoryReports() {
  const t = useTranslations("DirectoryReports"), reports = useTranslations("Ministers"), locale = useLocale();
  const [ministers, setMinisters] = useState<StaffMinisterReport[]>([]), [invitations, setInvitations] = useState<StaffInquiryReport[]>([]);
  const [next, setNext] = useState<Cursor>(null), [state, setState] = useState<"loading" | "ready" | "failed" | "stale">("loading");
  const day = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value));

  const load = useCallback(async () => {
    const [first, second] = await Promise.all(["/api/platform/ministers/reports", "/api/platform/inquiries/reports"].map((url) => fetch(url, { cache: "no-store" }).catch(() => null)));
    // Staff reports need a sign-in from the last 15 minutes.
    if (first?.status === 401 || second?.status === 401) { setState("stale"); return; }
    if (!first?.ok || !second?.ok) { setState("failed"); return; }
    setMinisters((await first.json() as { items: StaffMinisterReport[] }).items);
    const page = await second.json() as { items: StaffInquiryReport[]; next: Cursor };
    setInvitations(page.items); setNext(page.next); setState("ready");
  }, []);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  async function more() {
    const response = await fetch(`/api/platform/inquiries/reports?${new URLSearchParams(next!)}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) { notify.error(t("failed")); return; }
    const page = await response.json() as { items: StaffInquiryReport[]; next: Cursor };
    setInvitations((items) => [...items, ...page.items]); setNext(page.next);
  }
  async function act(url: string, body?: unknown) {
    const response = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
    if (!response?.ok) notify.error(t("failed"));
    await load();
  }
  if (state === "stale") return <Alert><AlertDescription className="flex flex-wrap items-center justify-between gap-3">{t("signInAgain")}<Button asChild className="min-h-11 rounded-full"><a href="/platform/check?next=%2Fplatform%2Fdirectory">{t("signIn")}</a></Button></AlertDescription></Alert>;
  if (state === "failed") return <Alert variant="destructive" role="alert"><AlertDescription>{t("failed")}</AlertDescription></Alert>;
  if (state === "loading") return <p aria-busy="true" className="text-sm text-muted-foreground">{t("loading")}</p>;
  if (!ministers.length && !invitations.length) return <EmptyState illustration="helpAllWell" title={t("empty")} />;
  const card = (key: string, title: string, reason: string, at: string, lines: (string | null)[], actions: React.ReactNode) => <li key={key}><Card className="gap-2 rounded-[20px] border-0 px-4 py-4 shadow-soft" data-report="">
    <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 basis-full truncate font-medium sm:basis-0 sm:grow">{title}</h3><Badge variant="secondary">{reason}</Badge><span className="text-xs text-muted-foreground">{day(at)}</span></div>
    {lines.filter(Boolean).map((line, index) => <p key={index} className="text-sm whitespace-pre-line break-words">{line}</p>)}
    <div className="flex flex-wrap justify-end gap-3">{actions}</div>
  </Card></li>;
  const why = (value: string) => reports(`reasons.${value as "other"}`);
  return <div className="max-w-3xl space-y-6">
    {ministers.length > 0 && <section className="space-y-3"><h2 className="text-sm font-medium text-muted-foreground">{t("profiles")}</h2><ul className="space-y-3">
      {ministers.map((item) => card(item.id, item.displayName, why(item.reason), item.createdAt, [item.note, item.about, item.experience, item.skills.join(", "), item.denominationOther],
        <><Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => void act(`/api/platform/ministers/${item.ministerId}/suspension`, { suspended: false })}>{t("keep")}</Button>
          <Button type="button" variant="destructive" className="min-h-11 rounded-full" onClick={() => void act(`/api/platform/ministers/${item.ministerId}/suspension`, { suspended: true })}>{t("takeDown")}</Button></>))}
    </ul></section>}
    {invitations.length > 0 && <section className="space-y-3"><h2 className="text-sm font-medium text-muted-foreground">{t("invitations")}</h2><ul className="space-y-3">
      {invitations.map((item) => card(item.id, item.name, why(item.reason), item.reportedAt, [item.message],
        <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => void act(`/api/platform/inquiries/${item.id}/resolution`)}>{t("decided")}</Button>))}
    </ul>{next && <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => void more()}>{t("more")}</Button>}</section>}
  </div>;
}
