/** Harvest-owned: asking a ministry to correct something, in the shared quick drawer (bottom drawer on a phone, dialog on a computer). No kit code. */
"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useOnce } from "@/hooks/use-once";
import { useRequest } from "@/hooks/use-request";
import type { CorrectionMinistry } from "@/server/correction-requests";

const endpoint = "/api/account/correction-requests";

export function CorrectionSheet({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const t = useTranslations("SettingsDialog.correction"), request = useRequest(), once = useOnce(), id = useId(), sending = useRef(false);
  const [ministries, setMinistries] = useState<CorrectionMinistry[] | null>(null), [tenantId, setTenantId] = useState("");
  const [wrong, setWrong] = useState(""), [shouldBe, setShouldBe] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void request<CorrectionMinistry[]>(endpoint, { method: "GET" }).then((result) => {
      if (!live) return;
      if (!result.ok) { setError(result.error); return; }
      setMinistries(result.data);
      if (result.data.length === 1) setTenantId(result.data[0].tenantId);
    });
    return () => { live = false; };
  }, [request]);
  const ready = Boolean(tenantId && wrong.trim() && shouldBe.trim());
  async function send() {
    // A second press before the button has greyed out would send it twice; the same words keep the same key, so the server keeps one either way.
    if (sending.current || !ready) return;
    sending.current = true; setBusy(true); setError("");
    const body = { tenantId, wrong: wrong.trim(), shouldBe: shouldBe.trim() };
    const result = await request(endpoint, { method: "POST", body: { ...body, key: once.key(body) } });
    sending.current = false; setBusy(false);
    once.answered(result);
    if (!result.ok) { setError(result.error); return; }
    onSent();
  }
  return <QuickSheet fit formId="correction" title={t("title")} submitLabel={t("send")} busyLabel={t("sending")} busy={busy} submitDisabled={!ready} error={error}
    onClose={onClose} onSubmit={() => void send()} marker={{ "data-correction-sheet": "" }}>
    {ministries?.length === 0 && <p role="status" className="text-sm text-muted-foreground">{t("none")}</p>}
    <QuickField id={`${id}-ministry`} label={t("ministry")}>
      <NativeSelect id={`${id}-ministry`} required value={tenantId} disabled={!ministries?.length} onChange={(event) => setTenantId(event.target.value)}>
        <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
        {ministries?.map((ministry) => <NativeSelectOption key={ministry.tenantId} value={ministry.tenantId}>{ministry.name}</NativeSelectOption>)}
      </NativeSelect>
    </QuickField>
    <QuickField id={`${id}-wrong`} label={t("wrong")}><Textarea id={`${id}-wrong`} required rows={3} maxLength={1000} value={wrong} onChange={(event) => setWrong(event.target.value)} /></QuickField>
    <QuickField id={`${id}-should`} label={t("shouldBe")}><Textarea id={`${id}-should`} required rows={3} maxLength={1000} value={shouldBe} onChange={(event) => setShouldBe(event.target.value)} /></QuickField>
    <p className="text-sm text-muted-foreground">{t("shared")}</p>
  </QuickSheet>;
}
