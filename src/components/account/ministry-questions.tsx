/** U07-01/02: what a ministry asked from a follow-up, waiting for the person's answer. Harvest composition of the shared Card, Item and Button. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import type { MinistryQuestion } from "@/server/follow-up-offers";
import { readAgainIfReachable } from "@/hooks/use-once";

const undoFor = 6000;
const endpoint = "/api/account/ministry-questions";

export function MinistryQuestions({ initial }: { initial: MinistryQuestion[] }) {
  const t = useTranslations("MinistryQuestions"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [held, setHeld] = useState<string[]>([]), [gone, setGone] = useState<string[]>([]);
  // A No is final, so it is held back while its card offers Undo. Leaving the page or the app sends it at once: a clear No is never lost.
  const waiting = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = waiting.current;
    function flush() {
      for (const [id, timer] of timers) {
        clearTimeout(timer);
        void fetch(endpoint, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ id, yes: false }) }).catch(() => {});
        setHeld((current) => current.filter((item) => item !== id)); setGone((current) => [...current, id]);
      }
      timers.clear();
    }
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hidden); flush(); };
  }, []);

  const send = (id: string, yes: boolean) => request<{ path: string | null }>(endpoint, { method: "POST", body: { id, yes } });
  async function yes(id: string) {
    setBusy(true);
    const result = await send(id, true);
    if (!result.ok) { setBusy(false); notify.error(result.error); void readAgainIfReachable(() => router.refresh()); return; }
    if (result.data.path) router.push(result.data.path);
  }
  function no(id: string) {
    setHeld((current) => [...current, id]);
    waiting.current.set(id, setTimeout(() => {
      waiting.current.delete(id);
      void send(id, false).then((result) => {
        setHeld((current) => current.filter((item) => item !== id));
        // A No that did not arrive brings the question back, with why.
        if (result.ok) { setGone((current) => [...current, id]); router.refresh(); } else { notify.error(result.error); void readAgainIfReachable(() => router.refresh()); }
      });
    }, undoFor));
  }
  function undo(id: string) {
    clearTimeout(waiting.current.get(id)); waiting.current.delete(id);
    setHeld((current) => current.filter((item) => item !== id));
  }
  const shown = initial.filter((question) => !gone.includes(question.id));
  if (!shown.length) return null;
  return <section className="space-y-3" data-ministry-questions="" aria-labelledby="ministry-questions-title">
    <h2 id="ministry-questions-title" className="text-sm font-semibold">{t("title")}</h2>
    <ul className="space-y-3">{shown.map((question) => <li key={question.id}>
    <Card className="py-0" data-density="comfortable">
      {held.includes(question.id)
        ? <Item className="flex-nowrap" role="status"><ItemContent><ItemTitle className="text-sm">{t("saidNo")}</ItemTitle><ItemDescription>{t(`ask.${question.kind}`, { title: question.title })}</ItemDescription></ItemContent>
          <ItemActions><Button type="button" variant="secondary" className="h-12 rounded-full px-5" onClick={() => undo(question.id)}>{t("undo")}</Button></ItemActions></Item>
        : <Item className="flex-wrap">
          <ItemContent className="basis-full sm:basis-0">
            <ItemTitle className="line-clamp-none text-sm">{t(`ask.${question.kind}`, { title: question.title })}</ItemTitle>
            <ItemDescription>{question.ministry}</ItemDescription>
          </ItemContent>
          <ItemActions className="w-full sm:w-auto">
            <Button type="button" className="h-12 flex-1 rounded-full sm:flex-none sm:px-6" disabled={busy} onClick={() => void yes(question.id)}>{t("yes")}</Button>
            <Button type="button" variant="secondary" className="h-12 flex-1 rounded-full sm:flex-none sm:px-6" disabled={busy} onClick={() => no(question.id)}>{t("no")}</Button>
          </ItemActions>
        </Item>}
    </Card>
  </li>)}</ul>
  </section>;
}
