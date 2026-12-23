"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScheduleTimePicker } from "@/components/newsletter/schedule-time-picker";
import { useCrmRequest } from "@/components/crm/request";
import { NewListRow } from "@/components/newsletter/new-list";

export type ListOption = { id: string; name: string; audienceId: string };
export type SenderOption = { id: string; address: string; displayName?: string | null };
export type Estimate = { selected: number; eligible: number; skipped: Record<string, number> };
export type When = { mode: "now" | "later"; at: string };

/** Live recipient estimate for a selection (debounced). `null` while counting or with no list; "error" when the count failed. */
export function useRecipientEstimate(tenantId: string, listIds: string[], segmentIds: string[]) {
  const request = useCrmRequest();
  const [estimate, setEstimate] = useState<Estimate | null>(null), [state, setState] = useState<"idle" | "error">("idle");
  const selection = JSON.stringify([listIds, segmentIds]);
  useEffect(() => {
    if (listIds.length === 0) return;
    let live = true;
    const timer = setTimeout(async () => {
      const result = await request<Estimate>(`/api/workspaces/${tenantId}/newsletter/recipient-estimate`, { method: "POST", body: { listIds, segmentIds } });
      if (!live) return;
      if (result.ok) { setEstimate(result.data); setState("idle"); } else setState("error");
    }, 350);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, tenantId, request]);
  return { estimate: listIds.length ? estimate : null, failed: state === "error" };
}

/** Who gets it: lists and saved groups, with the live count of the people who may be emailed. */
export function AudienceFields({ tenantId, lists, groups, listIds, segmentIds, onSelection }: {
  tenantId: string; lists: ListOption[]; groups: ListOption[]; listIds: string[]; segmentIds: string[]; onSelection: (listIds: string[], segmentIds: string[]) => void;
}) {
  const t = useTranslations("NewsletterCampaigns.send");
  const { estimate, failed } = useRecipientEstimate(tenantId, listIds, segmentIds);
  const toggleList = (id: string, on: boolean) => {
    const next = on ? [...listIds, id] : listIds.filter((x) => x !== id);
    const audiences = new Set(lists.filter((l) => next.includes(l.id)).map((l) => l.audienceId));
    onSelection(next, segmentIds.filter((s) => audiences.has(groups.find((g) => g.id === s)?.audienceId ?? "")));
  };
  const toggleGroup = (id: string, on: boolean) => onSelection(listIds, on ? [...segmentIds, id] : segmentIds.filter((x) => x !== id));
  const skipped = estimate ? Object.values(estimate.skipped).reduce((n, v) => n + (v ?? 0), 0) : 0;
  return <div className="space-y-4" data-audience-fields="">
    <fieldset className="space-y-1"><legend className="mb-1 text-sm font-medium">{t("lists")}</legend>
      <NewListRow tenantId={tenantId} onCreated={(id) => onSelection([...listIds, id], segmentIds)} />
      {lists.map((l) => <Label key={l.id} className="flex min-h-11 items-center gap-3 font-normal"><Checkbox checked={listIds.includes(l.id)} onCheckedChange={(v) => toggleList(l.id, v === true)} />{l.name}</Label>)}</fieldset>
    {groups.length > 0 && <fieldset className="space-y-1"><legend className="mb-1 text-sm font-medium">{t("groups")}</legend>
      {groups.map((g) => { const allowed = lists.some((l) => listIds.includes(l.id) && l.audienceId === g.audienceId);
        return <Label key={g.id} className="flex min-h-11 items-center gap-3 font-normal"><Checkbox disabled={!allowed} checked={segmentIds.includes(g.id)} onCheckedChange={(v) => toggleGroup(g.id, v === true)} />{g.name}</Label>; })}</fieldset>}
    <div role="status" aria-live="polite" className="rounded-lg border bg-muted/30 p-3 text-sm" data-recipient-count>
      {listIds.length === 0 ? t("chooseList") : failed ? t("countFailed") : !estimate ? t("counting")
        : <><p className="font-medium">{t("count", { eligible: estimate.eligible, selected: estimate.selected })}</p>{skipped > 0 && <p className="text-muted-foreground">{t("skipped", { count: skipped })}</p>}</>}
      <p className="mt-1 text-muted-foreground">{t("autoSkip")}</p></div>
  </div>;
}

/** When it goes, in the ministry's time zone. */
export function WhenFields({ when, onWhen, timeZone }: { when: When; onWhen: (when: When) => void; timeZone: string }) {
  const t = useTranslations("NewsletterCampaigns.send");
  return <div className="space-y-3" data-when-fields="">
    <RadioGroup value={when.mode} onValueChange={(v) => onWhen({ ...when, mode: v as "now" | "later" })} className="gap-1" aria-label={t("when")}>
      <Label className="flex min-h-11 items-center gap-3 font-normal"><RadioGroupItem value="now" />{t("now")}</Label>
      <Label className="flex min-h-11 items-center gap-3 font-normal"><RadioGroupItem value="later" />{t("pickTime")}</Label></RadioGroup>
    {when.mode === "later" && <div className="space-y-2"><ScheduleTimePicker id="nl-at" legend={t("time")} timeLabel={t("timeOfDay")} describedBy="nl-at-zone" timeZone={timeZone} value={when.at} onChange={(at) => onWhen({ ...when, at })} />
      <p id="nl-at-zone" className="text-sm text-muted-foreground" data-time-zone>{t("zone", { zone: timeZone })}</p></div>}
  </div>;
}

/** From and reply-to: only proven addresses; setting one up is its own page. */
export function SenderFields({ tenantId, senders, senderId, replyToId, onIdentity }: {
  tenantId: string; senders: SenderOption[]; senderId: string | null; replyToId: string | null; onIdentity: (key: "senderId" | "replyToId", id: string | null) => void;
}) {
  const t = useTranslations("NewsletterCampaigns.send");
  return <div className="space-y-3">
    {(["senderId", "replyToId"] as const).map((key) => <div key={key} className="space-y-1"><Label htmlFor={`nl-${key}`}>{t(key === "senderId" ? "from" : "replyTo")}</Label>
      <NativeSelect id={`nl-${key}`} className="w-full" value={(key === "senderId" ? senderId : replyToId) ?? ""} onChange={(e) => onIdentity(key, e.target.value || null)}>
        <NativeSelectOption value="">{t("noSender")}</NativeSelectOption>{senders.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.displayName ? t("senderOption", { name: s.displayName, address: s.address }) : s.address}</NativeSelectOption>)}</NativeSelect></div>)}
    {senders.length === 0 && <p className="text-sm"><Link href={`/workspaces/${tenantId}/newsletter/sender`} className="inline-flex min-h-11 items-center underline underline-offset-4" data-sender-link>{t("setUpSender")}</Link></p>}
  </div>;
}
