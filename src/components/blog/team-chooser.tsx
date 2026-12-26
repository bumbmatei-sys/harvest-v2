"use client";
/* eslint-disable @next/next/no-img-element -- private team photos, served per request */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Users } from "lucide-react";
import type { AlbumState } from "@/components/blog/use-album";
import { NamesQuestion } from "@/components/names-question";
import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import type { TeamChoice } from "@/lib/blog-team";
import { cn } from "@/lib/utils";

/** "31 from the team": staff tick the photos that appear, then "Show 24 photos". Shown only when the trip's team added some. */
export function TeamChooser({ tenantId, postId, state }: { tenantId: string; postId: string; state: AlbumState }) {
  const t = useTranslations("Blog.team"), names = useTranslations("NamesQuestion"), request = useRequest();
  const api = `/api/workspaces/${tenantId}/blog/posts/${postId}/team-photos`;
  const [choices, setChoices] = useState<TeamChoice[]>([]), [open, setOpen] = useState(false), [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [asks, setAsks] = useState(false), [error, setError] = useState("");
  useEffect(() => { let live = true; void request<TeamChoice[]>(api, { method: "GET" }).then((r) => { if (live && r.ok) setChoices(r.data); }); return () => { live = false; }; }, [api, request]);
  if (!choices.length) return null;
  /** Ticks what the album holds now. */
  async function show() {
    setError("");
    const fresh = await request<TeamChoice[]>(api, { method: "GET" });
    const list = fresh.ok ? fresh.data : choices;
    setChoices(list); setPicked(list.filter((choice) => choice.chosen).map((choice) => choice.id)); setOpen(true);
  }
  async function save(namesChecked = false) {
    setBusy(true); setError("");
    const result = await state.chooseTeam(picked, namesChecked);
    setBusy(false);
    if (result.ok) { setAsks(false); setOpen(false); return; }
    if ("asks" in result) { setAsks(true); return; }
    setAsks(false); setError(result.error);
  }
  return <>
    <Button type="button" variant="secondary" className="h-12 w-full rounded-full" onClick={() => void show()} data-team-choose=""><Users aria-hidden="true" />{t("open", { count: choices.length })}</Button>
    <ResponsivePanel open={open} onOpenChange={setOpen} title={t("choose")} name="data-team-panel" wide
      footer={<Button type="button" className="h-12 w-full rounded-full" disabled={busy} onClick={() => void save()}>{busy && <Spinner decorative size="sm" />}{t("show", { count: picked.length })}</Button>} plainFooter>
      <p className="mb-2 text-center text-sm text-muted-foreground">{t("fromTeam", { count: choices.length })}</p>
      {error && <Alert variant="destructive" role="alert" className="mb-2"><AlertDescription>{error}</AlertDescription></Alert>}
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-1 lg:grid-cols-7">{choices.map((choice, index) => { const on = picked.includes(choice.id); return <li key={choice.id} className="aspect-square min-w-0">
        <button type="button" aria-pressed={on} aria-label={t("by", { position: index + 1, name: choice.by })} data-team-photo="" onClick={() => setPicked((list) => on ? list.filter((id) => id !== choice.id) : [...list, choice.id])}
          className="relative block size-full overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <img src={`${api}/${choice.id}`} alt="" loading="lazy" className="size-full object-cover" />
          <span aria-hidden="true" className={cn("absolute end-1.5 top-1.5 grid size-6 place-items-center rounded-full border-2 border-[var(--hv-tile-fg)]", on ? "bg-primary text-primary-foreground" : "bg-foreground/40")}>{on && <Check className="size-3.5" />}</span>
          {choice.by && <span aria-hidden="true" className="absolute start-1.5 bottom-1.5 max-w-[calc(100%-0.75rem)] truncate rounded-lg bg-background/85 px-2 py-0.5 text-xs font-semibold text-foreground">{choice.by}</span>}
        </button></li>; })}</ul>
    </ResponsivePanel>
    <NamesQuestion open={asks} onOpenChange={(next) => { if (!next) setAsks(false); }} confirm={names("publish")} notYet={names("back")} description={t("show", { count: picked.length })} onConfirm={async () => { await save(true); }} />
  </>;
}
