/** U07-01/02: what a ministry asked from a follow-up, waiting for the person's answer. Harvest composition of the shared Card, Item and Button. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import type { MinistryQuestion } from "@/server/follow-up-offers";

const undoFor = 6000;

export function MinistryQuestions({ initial }: { initial: MinistryQuestion[] }) {
  const t = useTranslations("MinistryQuestions"), request = useRequest(), router = useRouter();
  const [questions, setQuestions] = useState(initial), [busy, setBusy] = useState(false);
  const send = (id: string, yes: boolean) => request<{ path: string | null }>("/api/account/ministry-questions", { method: "POST", body: { id, yes } });
  async function yes(id: string) {
    setBusy(true);
    const result = await send(id, true);
    if (!result.ok) { setBusy(false); notify.error(result.error); router.refresh(); return; }
    if (result.data.path) router.push(result.data.path);
  }
  /** A No is final, so it is held back while the message offers Undo and sent when that time is over; until then nothing is recorded. */
  function no(question: MinistryQuestion) {
    setQuestions((current) => current.filter((item) => item.id !== question.id));
    const timer = setTimeout(() => void send(question.id, false).then((result) => { if (!result.ok) notify.error(result.error); router.refresh(); }), undoFor);
    notify.success(t("saidNo"), { duration: undoFor, action: { label: t("undo"), onClick: () => { clearTimeout(timer); setQuestions((current) => [question, ...current]); } } });
  }
  if (!questions.length) return null;
  return <section className="space-y-3" data-ministry-questions="" aria-labelledby="ministry-questions-title">
    <h2 id="ministry-questions-title" className="text-sm font-semibold">{t("title")}</h2>
    <ul className="space-y-3">{questions.map((question) => <li key={question.id}>
    <Card className="py-0">
      <Item className="flex-wrap">
        <ItemContent className="basis-full sm:basis-0">
          <ItemTitle className="line-clamp-none text-sm">{t(`ask.${question.kind}`, { title: question.title })}</ItemTitle>
          <ItemDescription>{question.ministry}</ItemDescription>
        </ItemContent>
        <ItemActions className="w-full sm:w-auto">
          <Button type="button" className="min-h-11 flex-1 sm:flex-none" disabled={busy} onClick={() => void yes(question.id)}>{t("yes")}</Button>
          <Button type="button" variant="outline" className="min-h-11 flex-1 sm:flex-none" disabled={busy} onClick={() => no(question)}>{t("no")}</Button>
        </ItemActions>
      </Item>
    </Card>
  </li>)}</ul>
  </section>;
}
