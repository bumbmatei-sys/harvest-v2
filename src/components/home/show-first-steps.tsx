/* Built from the shared Settings list (no kit code). */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ListChecks } from "lucide-react";
import { SettingsList } from "@/components/settings/settings-list";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
// A type only: the pictured names in that file would pull their message groups into every page. The server sends the goals.
import type { GoalId } from "@/lib/first-run";
import { notify } from "@/lib/toast";

type Read = { hidden: boolean; offered?: boolean; goal?: GoalId | null; goals?: GoalId[] };

/**
 * "First steps" in Settings: brings a hidden card back to its Home, and for a ministry keeps the goal changeable when the card is finished or hidden.
 * Nothing shows when there is neither.
 */
export function ShowFirstSteps({ url }: { url: string }) {
  const t = useTranslations("FirstSteps"), words = useTranslations("Onboarding.goal.goals"), request = useRequest(), [hidden, setHidden] = useState(false), [goal, setGoal] = useState<GoalId | "" | null>(null), [goals, setGoals] = useState<GoalId[]>([]);
  useEffect(() => {
    let live = true;
    void request<Read>(url, { method: "GET" }).then((result) => {
      if (!live || !result.ok) return;
      setHidden(result.data.hidden);
      setGoal(result.data.offered ? result.data.goal ?? "" : null);
      setGoals(result.data.goals ?? []);
    });
    return () => { live = false; };
  }, [url, request]);
  async function choose(next: GoalId) {
    const before = goal;
    setGoal(next);
    const result = await request(url, { method: "PUT", body: { goal: next } });
    if (!result.ok) { setGoal(before); notify.error(result.error); }
  }
  async function show() {
    setHidden(false);
    const result = await request(url, { method: "PUT", body: { hidden: false } });
    if (!result.ok) { setHidden(true); notify.error(result.error); }
  }
  if (!hidden && goal === null) return null;
  return <>
    {goal !== null && <FieldCard title={t("title")}>
      <CardField label={t("changeGoal")}>{(id) => <NativeSelect id={id} value={goal} onChange={(event) => void choose(event.target.value as GoalId)}>
        {goal === "" && <NativeSelectOption value="" disabled>{t("noGoal")}</NativeSelectOption>}
        {goals.map((option) => <NativeSelectOption key={option} value={option}>{words(option)}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
    </FieldCard>}
    {hidden && <SettingsList groups={[{ id: "first-steps", rows: [{ id: "first-steps", kind: "open", icon: ListChecks, label: t("show"), onSelect: () => void show() }] }]} />}
  </>;
}
