"use client";

import { EmptyState } from "@/components/empty-state";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChipRow } from "@/components/discover/discover-chips";
import { StaffHideDialog } from "@/components/platform/staff-hide-dialog";
import { useRequest } from "@/hooks/use-request";
import type { StaffChurchListing } from "@/server/platform/church-directory";

const states = ["pending", "reported", "verified", "suspended"] as const;

/** Harvest staff: church listings waiting, reported, listed and suspended. Verify, reject or suspend with a reason, or dismiss the reports. */
/** The second check is older than 15 minutes: do it again and come back. */
const confirmAgain = () => window.location.replace("/platform/check?next=%2Fplatform%2Fchurches");

export function StaffChurchReview() {
  const t = useTranslations("ChurchStaff"), kinds = useTranslations("ChurchStaff.kinds"), request = useRequest();
  const [state, setState] = useState<(typeof states)[number]>("pending");
  const [items, setItems] = useState<StaffChurchListing[] | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<{ item: StaffChurchListing; action: "reject" | "suspend" } | null>(null);

  const load = useCallback((next: string) => request<{ items: StaffChurchListing[] }>(`/api/platform/churches/queue?state=${next}`, { method: "GET" })
    .then((result) => { if (result.ok) setItems(result.data.items); else if (result.status === 401) confirmAgain(); else setError(result.error); }), [request]);
  useEffect(() => { void load(state); }, [load, state]);

  async function act(item: StaffChurchListing, path: "verification" | "decision", method: "PUT" | "POST", body: unknown) {
    setBusy(true); setError("");
    const result = await request(`/api/platform/churches/${item.ministryId}/${path}`, { method, body });
    setBusy(false);
    // Changed since it was shown: the list is read again, so the next look is at what is there now.
    if (!result.ok) { if (result.status === 401) confirmAgain(); setError(result.error); if (result.status === 409) await load(state); return result.error; }
    await load(state);
    return undefined;
  }

  return <div className="space-y-4">
    <ChipRow label={t("title")} labelHidden className="mx-0 px-0" chips={states.map((value) => ({ id: value, label: t(`states.${value}`), active: state === value, onSelect: () => { if (value === state) return; setItems(null); setError(""); setState(value); } }))} />
    <div className="space-y-4">
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        {items?.length === 0 && <EmptyState illustration={state === "pending" || state === "reported" ? "helpAllWell" : "emptyList"} size="compact" title={t("empty")} />}
        <ul className="grid gap-4 lg:grid-cols-[repeat(auto-fit,minmax(28rem,1fr))]">{items?.map((item) => <li key={item.ministryId}><Card className="h-full rounded-[20px] border-0 py-4 shadow-soft" data-staff-church={item.ministryId}><CardContent className="space-y-3 px-4">
          <div className="flex flex-wrap items-center gap-2"><h2 className="min-w-0 flex-1 text-base font-semibold break-words">{item.name}</h2>
            {item.changed && <Badge data-staff-church-changed="">{t("changed")}</Badge>}
        {item.expired && <Badge variant="outline">{t("expired")}</Badge>}
            {item.suspended && <Badge variant="destructive">{t("states.suspended")}</Badge>}</div>
          {!(item.approved && item.current) && <ul className="space-y-1 text-sm">{item.locations.map((place) => <li key={place.name} className="break-words">{[place.name, place.address1, place.address2, place.city, place.region, place.postalCode, place.country].filter(Boolean).join(", ")}</li>)}</ul>}
          {item.approved && item.current && <dl className="grid gap-2 border-y py-3 text-sm" data-staff-church-change="">
            {([["approved", item.approved], ["now", item.current]] as const).map(([label, facts]) => <div key={label} data-staff-church-facts={label}>
              <dt className="text-muted-foreground">{t(label)}</dt><dd className="break-words">{facts.name}</dd>{facts.addresses.map((line) => <dd key={line} className="break-words">{line}</dd>)}</div>)}
          </dl>}
          <dl className="grid gap-1 text-sm">
            {item.method && <div><dt className="text-muted-foreground">{t(`methods.${item.method}`)}</dt>{item.evidence && <dd className="break-all">{item.evidence}</dd>}</div>}
            <div><dd>{t(item.publicVenues ? "venuesConfirmed" : "venuesUnconfirmed")}</dd></div>
            {item.reason && <div><dd className="break-words">{item.reason}</dd></div>}
          </dl>
          {item.duplicates.length > 0 && <p className="text-sm break-words" data-staff-church-duplicates="">{t("duplicates", { names: item.duplicates.map((other) => other.name).join(", ") })}</p>}
          {item.reports.length > 0 && <ul className="space-y-1 border-t pt-3 text-sm">{item.reports.map((report, index) => <li key={index} className="break-words">
            <span className="font-medium">{kinds(report.kind as "closed")}</span>{report.detail && <span className="block">{report.detail}</span>}</li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            {(!item.verifiedAt || item.expired || item.changed) && <Button type="button" size="responsive" className="rounded-full" disabled={busy} onClick={() => void act(item, "verification", "PUT", { verified: true, seen: item.seen })}>{t(item.changed ? "approve" : "verify")}</Button>}
            {((!item.verifiedAt && !item.suspended && !item.reason) || item.changed) && <Button type="button" size="responsive" className="rounded-full" variant="outline" disabled={busy} onClick={() => setDeciding({ item, action: "reject" })}>{t("reject")}</Button>}
            {!item.suspended && <Button type="button" size="responsive" className="rounded-full" variant="outline" disabled={busy} onClick={() => setDeciding({ item, action: "suspend" })}>{t("suspend")}</Button>}
            {item.reports.length > 0 && <Button type="button" size="responsive" className="rounded-full" variant="ghost" disabled={busy} onClick={() => void act(item, "decision", "POST", { action: "dismiss" })}>{t("dismiss")}</Button>}
          </div>
        </CardContent></Card></li>)}</ul>
    </div>
    {deciding && <StaffHideDialog id="church-decision-reason" title={t(`${deciding.action}Title`, { name: deciding.item.name })} reasonLabel={t("reason")} cancelLabel={t("cancel")} hideLabel={t(deciding.action)}
      onClose={() => setDeciding(null)} onHide={async (reason) => {
        const problem = await act(deciding.item, "decision", "POST", { action: deciding.action, reason });
        if (!problem) setDeciding(null);
        return problem;
      }} />}
  </div>;
}
