/** U07-01/02: from a case, ask the person whether they would like a community, course or reading plan. Shared select, field and badge. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import type { FollowUpOffer, FollowUpOfferTarget } from "@/server/follow-up-offers";
import { readAgainIfReachable } from "@/hooks/use-once";

const kinds = ["community", "course", "plan"] as const;
const tones = { waiting: "info", yes: "success", no: "neutral", withdrawn: "neutral", unavailable: "warning" } as const;

export function FollowUpOfferCard({ tenantId, caseId, canAsk, offers, targets }: { tenantId: string; caseId: string; canAsk: boolean; offers: FollowUpOffer[]; targets: FollowUpOfferTarget[] }) {
  const t = useTranslations("FollowUp.offer"), request = useRequest(), router = useRouter();
  const [chosen, setChosen] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function ask() {
    const [kind, targetId] = chosen.split(":");
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/followup-cases/${caseId}/offers`, { method: "POST", body: { kind, targetId } });
    setBusy(false);
    if (!result.ok) { setError(result.error); void readAgainIfReachable(() => router.refresh()); return; }
    setChosen(""); router.refresh();
  }
  return <div className="grid gap-3" data-follow-up-offer="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {offers.length > 0 && <ul className="divide-y">{offers.map((offer) => <li key={offer.id} className="flex min-h-11 items-center justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0"><span className="block truncate font-medium">{offer.title}</span><span className="block text-xs text-muted-foreground">{t(`kinds.${offer.kind}`)}</span></span>
      <StatusBadge tone={tones[offer.status]} label={t(`status.${offer.status}`)} />
    </li>)}</ul>}
    {canAsk && targets.length > 0 && <Field className="gap-2"><FieldLabel htmlFor="follow-up-offer">{t("field")}</FieldLabel>
      <NativeSelect id="follow-up-offer" className="min-h-11 w-full lg:min-h-9" disabled={busy} value={chosen} onChange={(event) => setChosen(event.target.value)}>
        <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
        {kinds.map((kind) => targets.some((item) => item.kind === kind) && <NativeSelectOptGroup key={kind} label={t(`kinds.${kind}`)}>
          {targets.filter((item) => item.kind === kind).map((item) => <NativeSelectOption key={item.id} value={`${kind}:${item.id}`}>{item.title}</NativeSelectOption>)}
        </NativeSelectOptGroup>)}
      </NativeSelect>
      <Button type="button" className="min-h-11 lg:min-h-9" disabled={busy || !chosen} onClick={() => void ask()}>{t("ask")}</Button></Field>}
  </div>;
}
