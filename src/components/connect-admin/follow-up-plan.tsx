/** U07-07: what happens next on a case and by which day. Harvest composition of the shared select and date field; each change is saved at once. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DatePicker } from "@/components/date-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { followUpNextActions, type FollowUpNextAction } from "@/lib/follow-up-cases";

/** The select and the date button drawn alike: one height, one fill, one text size. */
const field = "h-12 rounded-[14px] border-0 bg-[var(--hv-field)]! text-base font-normal shadow-none";

export function FollowUpPlan({ tenantId, caseId, version, dueOn, nextAction }: { tenantId: string; caseId: string; version: number; dueOn: string | null; nextAction: FollowUpNextAction | null }) {
  const t = useTranslations("FollowUp"), request = useRequest(), router = useRouter();
  const [plan, setPlan] = useState({ dueOn, nextAction }), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save(next: typeof plan) {
    const before = plan;
    setPlan(next); setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/followup-cases/${caseId}`, { method: "PATCH", body: { ...next, version } });
    setBusy(false);
    if (!result.ok) { setPlan(before); setError(result.details?.reason === "stale" ? t("errors.stale") : result.error); return; }
    router.refresh();
  }
  // Form fields, not compact buttons: the date field keeps the select's size on a phone too.
  return <div className="grid gap-3" data-follow-up-plan="" data-density="comfortable">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <Field className="gap-2"><FieldLabel htmlFor="follow-up-next">{t("plan.next")}</FieldLabel>
      <NativeSelect id="follow-up-next" className={`w-full ${field}`} disabled={busy} value={plan.nextAction ?? ""} onChange={(event) => void save({ ...plan, nextAction: (event.target.value || null) as FollowUpNextAction | null })}>
        <NativeSelectOption value="">{t("plan.none")}</NativeSelectOption>
        {followUpNextActions.map((value) => <NativeSelectOption key={value} value={value}>{t(`plan.actions.${value}`)}</NativeSelectOption>)}
      </NativeSelect></Field>
    <Field className="gap-2"><FieldLabel htmlFor="follow-up-due">{t("plan.due")}</FieldLabel>
      {/* "Clear" sits inside the field, at its end. */}
      <div className="relative grid"><DatePicker id="follow-up-due" className={plan.dueOn ? `${field} pe-20` : field} value={plan.dueOn ?? ""} disabled={busy} onChange={(value) => void save({ ...plan, dueOn: value || null })} />
        {plan.dueOn && <Button type="button" variant="ghost" className="absolute end-1 top-0.5 h-11 px-3 text-sm font-semibold" disabled={busy} onClick={() => void save({ ...plan, dueOn: null })}>{t("plan.clear")}</Button>}</div></Field>
  </div>;
}
