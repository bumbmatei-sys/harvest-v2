"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckIcon, MailXIcon } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { request } from "@/hooks/use-request";
import { preferenceTokenShape } from "@/lib/newsletter-preference";
import { notify } from "@/lib/toast";
import { firstCharacter } from "@/lib/initials";

type View = { scope: "list" | "all"; hint: string | null; ministry: string; list: string | null; visit: string | null; again: string | null };
type State = { step: "loading" } | { step: "gone" } | { step: "ask" | "done"; view: View; all: boolean };

const API = "/api/newsletter/unsubscribe";
const readView = (token: string) => request<{ view?: View | null }>(API, { method: "POST", body: { view: true, token } });

/** The unsubscribe link's page: what it would stop, one button, then "done" with the normal way back in. */
export function StopEmails() {
  const t = useTranslations("NewsletterForms.unsubscribe");
  const token = useRef<string | null>(null);
  const [state, setState] = useState<State>({ step: "loading" });
  const [picked, setPicked] = useState({ list: true, all: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Read once, then take it out of the address bar; a second run (development strict mode) must not overwrite it.
    token.current ??= new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
    let live = true;
    void (async () => {
      const result = preferenceTokenShape.test(token.current!) ? await readView(token.current!) : null;
      if (!live) return;
      if (result && !result.ok) notify.error(result.error);
      const view = result?.ok ? result.data.view : null;
      setState(view ? { step: "ask", view, all: view.scope === "all" } : { step: "gone" });
      if (view?.scope === "all") setPicked({ list: true, all: true });
    })();
    return () => { live = false; };
  }, []);

  async function stop(view: View) {
    setBusy(true);
    const all = view.scope === "all" || picked.all;
    const sent = await request(API, { method: "POST", body: all ? { everything: true, token: token.current } : { scope: "list", token: token.current } });
    // The answer is the same whatever happened, so ask again: a link that did its work no longer shows anything.
    const after = sent.ok ? await readView(token.current!) : sent;
    setBusy(false);
    if (!after.ok || after.data.view !== null) { notify.error(t("failed")); return; }
    setState({ step: "done", view, all });
  }

  if (state.step === "loading") return <div className="flex justify-center py-16"><Spinner /></div>;

  if (state.step === "gone") return <Panel icon={<span className="text-muted-foreground flex size-18 items-center justify-center rounded-full bg-[var(--hv-field)]"><MailXIcon className="size-8" aria-hidden="true" /></span>}
    title={t("goneTitle")} body={t("goneBody")}>
    <Button asChild variant="secondary" size="lg" className="min-h-14 w-full rounded-full bg-[var(--hv-field)] text-base font-semibold hover:bg-[var(--hv-field)]/80"><Link href="/">{t("home")}</Link></Button>
  </Panel>;

  const { view } = state;
  if (state.step === "done") return <Panel icon={<span className="flex size-18 items-center justify-center rounded-full bg-[var(--initials-green-bg)] text-[var(--initials-green)]"><CheckIcon className="size-9" aria-hidden="true" /></span>}
    title={t("doneTitle")} body={state.all || !view.list ? t("doneAll", { ministry: view.ministry }) : t("doneList", { list: view.list })}>
    {view.visit && <Button asChild size="lg" className="min-h-14 w-full rounded-full text-base font-semibold"><a href={view.visit}>{t("visit", { ministry: view.ministry })}</a></Button>}
    {view.again && <Button asChild variant="secondary" size="lg" className="min-h-14 w-full rounded-full bg-[var(--hv-field)] text-base font-semibold hover:bg-[var(--hv-field)]/80"><a href={view.again}>{t("again")}</a></Button>}
  </Panel>;

  const rows = [
    ...(view.scope === "list" ? [{ id: "list" as const, label: t("thisList"), detail: view.list }] : []),
    { id: "all" as const, label: t("everything", { ministry: view.ministry }), detail: null },
  ];
  return <Panel icon={<Avatar className="size-20"><AvatarFallback className="bg-primary text-primary-foreground text-3xl font-bold">{firstCharacter(view.ministry).toUpperCase()}</AvatarFallback></Avatar>}
    title={t("title")} body={view.hint}>
    <Card className="shadow-soft w-full gap-0 py-0 text-left">
      <CardContent className="divide-y px-4">
        {rows.map((row) => <label key={row.id} className="flex min-h-16 items-center justify-between gap-3 py-3">
          <span className="min-w-0"><span className="block text-base font-semibold break-words">{row.label}</span>
            {row.detail && <span className="text-muted-foreground block text-sm break-words">{row.detail}</span>}</span>
          <Checkbox className="size-7 rounded-md" checked={picked[row.id]} disabled={busy || view.scope === "all"}
            onCheckedChange={(checked) => setPicked((now) => ({ ...now, [row.id]: checked === true }))} />
        </label>)}
      </CardContent>
    </Card>
    <Button size="lg" className="min-h-14 w-full rounded-full text-base font-semibold" disabled={busy || (!picked.all && !picked.list)} onClick={() => void stop(view)}>
      {busy && <Spinner decorative size="sm" />}{t("button")}
    </Button>
  </Panel>;
}

function Panel({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string | null; children: React.ReactNode }) {
  return <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 text-center" aria-live="polite">
    {icon}
    <h1 className="mt-2 text-[1.75rem] leading-tight font-bold tracking-tight">{title}</h1>
    {body && <p className="text-muted-foreground text-base break-words">{body}</p>}
    <div className="mt-4 flex w-full flex-col gap-3">{children}</div>
  </div>;
}
