/** Harvest-owned composition, no kit code of its own: the settings card is the shared SettingsSection (modelled on the admin-dashboard settings page) with the shared Field and Textarea. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRequest } from "@/hooks/use-request";
import { SaveClash } from "@/components/save-clash";
import { theirSave } from "@/lib/their-save";
import { notify } from "@/lib/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

const MAX = 1000;

/** The receipt and statement footer (up to 1000 characters), saved for the whole ministry; every receipt and statement shows it under the thank-you line. */
export function ReceiptFooterForm({ tenantId, footer: initial }: { tenantId: string; footer: string }) {
  const t = useTranslations("ManualGiving"), request = useRequest();
  const [footer, setFooter] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // The footer this form started from, and a newer one somebody else saved.
  const [was, setWas] = useState(initial), [theirs, setTheirs] = useState<string | null>(null);
  async function save(event?: React.FormEvent, from = was) {
    event?.preventDefault();
    setBusy(true); setError(""); setTheirs(null);
    const result = await request<{ footer: string }>(`/api/workspaces/${tenantId}/giving/receipt-settings`, { method: "PUT", body: { footer, was: from } });
    setBusy(false);
    if (!result.ok) {
      const stored = theirSave<{ footer: string }>(result);
      if (stored) setTheirs(stored.footer); else setError(result.error);
      return;
    }
    setWas(result.data.footer);
    // What was typed while the save ran stays.
    setFooter((current) => current === footer ? result.data.footer : current);
    notify.success(t("settings.saved"));
  }
  return <form onSubmit={(event) => void save(event)} className="space-y-4" data-receipt-footer-form="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {theirs !== null && <SaveClash theirs={[{ label: t("settings.footer"), value: theirs }]} disabled={busy} onMine={() => { setWas(theirs); void save(undefined, theirs); }} onTheirs={() => { setFooter(theirs); setWas(theirs); setTheirs(null); }} />}
    <Field>
      <FieldLabel htmlFor="receipt-footer">{t("settings.footer")}</FieldLabel>
      <Textarea id="receipt-footer" value={footer} maxLength={MAX} rows={5} onChange={(event) => setFooter(event.target.value)} placeholder={t("settings.footerPlaceholder")} />
      <p className="text-muted-foreground text-end text-xs tabular-nums" aria-live="polite">{t("settings.characterCount", { count: footer.length, max: MAX })}</p>
    </Field>
    <div className="flex justify-end">
      <Button type="submit" className="min-h-11 lg:min-h-9" disabled={busy}>{busy && <Spinner decorative />}{busy ? t("settings.saving") : t("settings.save")}</Button>
    </div>
  </form>;
}
