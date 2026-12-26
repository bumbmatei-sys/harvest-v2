"use client";
import { builderMainButton } from "@/components/builder/builder-phone";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { useCrmRequest } from "@/components/crm/request";

export type PointsTarget = { tenantId: string; communityId: string };
export type PointsSettingsValue = { enabled: boolean; post: number; reply: number; lesson: number; event: number; thresholds: number[] };
const endpoint = ({ tenantId, communityId }: PointsTarget) => `/api/workspaces/${tenantId}/communities/${communityId}/points`;
// "Attend events" is not offered: no host attendance screen exists yet, so such a challenge could never complete. The server still accepts it and existing ones still display.
const goals = ["post", "reply", "lesson"] as const;

/** Local date and time as the value a datetime-local input takes (no seconds, no zone). */
const local = (time: number) => { const date = new Date(time - new Date(time).getTimezoneOffset() * 60_000); return date.toISOString().slice(0, 16); };

/**
 * Host form: a new challenge (title, goal, how many, start and end). Open state is controlled so the phone's round add button and the desktop button
 * share one dialog. The server checks the host role again and the dates.
 */
export function NewChallengeDialog({ target, open, onOpenChange }: { target: PointsTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("CommunityPoints.host.challenge"), goal = useTranslations("CommunityPoints.challenges.goal"), router = useRouter(), request = useCrmRequest();
  const [title, setTitle] = useState(""), [kind, setKind] = useState<(typeof goals)[number]>("post"), [count, setCount] = useState("3");
  const [starts, setStarts] = useState(() => local(Date.now())), [ends, setEnds] = useState(() => local(Date.now() + 7 * 86_400_000));
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const result = await request(endpoint(target), { method: "POST", body: { action: "create", input: {
      title: title.trim(), goal: kind, target: Number(count), startsAt: new Date(starts).toISOString(), endsAt: new Date(ends).toISOString() } } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setTitle(""); onOpenChange(false); router.refresh();
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent><form onSubmit={submit} className="space-y-5">
      <DialogHeader><DialogTitle>{t("title")}</DialogTitle></DialogHeader>
      <Field><FieldLabel htmlFor="challenge-title">{t("name")}</FieldLabel>
        <Input id="challenge-title" className="min-h-11" value={title} maxLength={120} required onChange={(event) => setTitle(event.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field><FieldLabel htmlFor="challenge-goal">{t("goal")}</FieldLabel>
          <NativeSelect id="challenge-goal" className="min-h-11 w-full" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            {goals.map((item) => <NativeSelectOption key={item} value={item}>{goal(item, { count: 1 })}</NativeSelectOption>)}</NativeSelect></Field>
        <Field><FieldLabel htmlFor="challenge-target">{t("target")}</FieldLabel>
          <Input id="challenge-target" className="min-h-11" type="number" inputMode="numeric" min={1} max={10000} required value={count} onChange={(event) => setCount(event.target.value)} /></Field>
        <Field><FieldLabel htmlFor="challenge-starts">{t("starts")}</FieldLabel>
          <Input id="challenge-starts" className="min-h-11" type="datetime-local" required value={starts} onChange={(event) => setStarts(event.target.value)} /></Field>
        <Field><FieldLabel htmlFor="challenge-ends">{t("ends")}</FieldLabel>
          <Input id="challenge-ends" className="min-h-11" type="datetime-local" required value={ends} onChange={(event) => setEnds(event.target.value)} /></Field>
      </div>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <DialogFooter><Button type="submit" className="min-h-11" disabled={busy || !title.trim() || !(Number(count) >= 1) || !starts || !ends}>{t(busy ? "creating" : "create")}</Button></DialogFooter>
    </form></DialogContent>
  </Dialog>;
}

const parseThresholds = (value: string) => value.split(/[,\s]+/).filter(Boolean).map(Number);
const increasing = (list: number[]) => list.every((item, index) => Number.isInteger(item) && item >= 1 && item <= 1_000_000 && (index === 0 || item > list[index - 1]));

/** Host form: switch points on or off, points per action and the points needed for each level. Controlled, or with its own trigger. */
export function PointsSettingsDialog({ target, settings, open, onOpenChange, trigger }: {
  target: PointsTarget; settings: PointsSettingsValue; open?: boolean; onOpenChange?: (open: boolean) => void; trigger?: React.ReactNode;
}) {
  const t = useTranslations("CommunityPoints.host.settingsForm"), common = useTranslations("CommunityPhone"), router = useRouter(), request = useCrmRequest();
  const [inner, setInner] = useState(false), shown = open ?? inner, setShown = onOpenChange ?? setInner;
  const [enabled, setEnabled] = useState(settings.enabled), [weights, setWeights] = useState({ post: String(settings.post), reply: String(settings.reply), lesson: String(settings.lesson), event: String(settings.event) });
  const [thresholds, setThresholds] = useState(settings.thresholds.join(", ")), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const levels = parseThresholds(thresholds), valid = increasing(levels) && levels.length <= 20 && (Object.values(weights).every((item) => item !== "" && Number(item) >= 0 && Number(item) <= 1000));
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); if (!valid) { setError(t("invalidThresholds")); return; }
    setBusy(true); setError("");
    const result = await request(endpoint(target), { method: "POST", body: { action: "settings", input: {
      enabled, post: Number(weights.post), reply: Number(weights.reply), lesson: Number(weights.lesson), event: Number(weights.event), thresholds: levels } } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setShown(false); router.refresh();
  }
  return <PhoneSheet open={shown} onOpenChange={setShown}>
    {trigger && <PhoneSheetTrigger asChild>{trigger}</PhoneSheetTrigger>}
    <PhoneSheetContent title={t("title")} closeLabel={common("close")} className="overflow-y-auto" data-points-settings=""><form onSubmit={submit} className="space-y-5">
      <Label htmlFor="points-enabled" className="flex min-h-11 items-center gap-3 font-normal"><Switch id="points-enabled" checked={enabled} onCheckedChange={setEnabled} />{t("enabled")}</Label>
      <div className="grid grid-cols-2 gap-4">
        {(["post", "reply", "lesson", "event"] as const).map((key) => <Field key={key}><FieldLabel htmlFor={`points-${key}`}>{t(key)}</FieldLabel>
          <Input id={`points-${key}`} className="min-h-11" type="number" inputMode="numeric" min={0} max={1000} value={weights[key]} onChange={(event) => setWeights({ ...weights, [key]: event.target.value })} /></Field>)}
      </div>
      <Field><FieldLabel htmlFor="points-thresholds">{t("thresholds")}</FieldLabel>
        <Input id="points-thresholds" className="min-h-11" inputMode="numeric" value={thresholds} placeholder={t("thresholdsPlaceholder")} aria-invalid={!increasing(levels)} onChange={(event) => setThresholds(event.target.value)} /></Field>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Button type="submit" data-round="" className={builderMainButton} disabled={busy || !valid}>{t(busy ? "saving" : "save")}</Button>
    </form></PhoneSheetContent>
  </PhoneSheet>;
}
