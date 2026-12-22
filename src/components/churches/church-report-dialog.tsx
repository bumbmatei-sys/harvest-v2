"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

const kinds = ["wrong_details", "closed", "moved", "duplicate", "not_a_church", "private_place"] as const;

/** Report one listing to Harvest staff: what is wrong, and a few words. The church is never told who reported it. */
export function ChurchReportDialog({ tenantId, open, onOpenChange }: { tenantId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("ChurchPage.report"), request = useRequest();
  const [kind, setKind] = useState<(typeof kinds)[number]>("wrong_details"), [detail, setDetail] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    setBusy(true); setError("");
    const result = await request(`/api/account/churches/${tenantId}/report`, { method: "POST", body: { kind, detail: detail.trim() } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setDetail(""); onOpenChange(false); notify.success(t("sent"));
  }
  return <ResponsivePanel open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }} title={t("title")} name="data-church-report" footer={<div className="grid grid-cols-2 gap-3">
    <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
    <Button type="button" className="min-h-11" disabled={busy} onClick={() => void submit()}>{t("send")}</Button>
  </div>}>
    <div className="flex flex-col gap-4">
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Field><FieldLabel htmlFor="church-report-kind">{t("kind")}</FieldLabel>
        <Select value={kind} onValueChange={(value) => setKind(value as typeof kind)}>
          <SelectTrigger id="church-report-kind" className="min-h-11 w-full lg:min-h-9"><SelectValue /></SelectTrigger>
          <SelectContent>{kinds.map((value) => <SelectItem key={value} value={value} className="min-h-11 lg:min-h-8">{t(`kinds.${value}`)}</SelectItem>)}</SelectContent>
        </Select></Field>
      <Field><FieldLabel htmlFor="church-report-detail">{t("detail")}</FieldLabel>
        <Textarea id="church-report-detail" rows={3} maxLength={500} value={detail} onChange={(event) => setDetail(event.target.value)} /></Field>
    </div>
  </ResponsivePanel>;
}
