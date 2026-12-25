"use client";
/* eslint-disable @next/next/no-img-element -- local previews of pictures the person just chose */
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations, useFormatter } from "next-intl";
import { CalendarDays, ChevronRight, Clock, Info, Plus, Smartphone, X } from "lucide-react";
import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { encodeHelpPicture } from "@/lib/help-picture";
import { helpLimits, helpTopics, helpWeights, type HelpKind } from "@/lib/help";
import { choice, helpCard, Tile } from "./help-parts";

type Details = { screen: string; version: string; device: string; browser: string; time: string };

/** The screen the person is on, as words: the address without ids, so nothing about other people rides along. */
export function screenName(pathname: string) {
  const words = pathname.split("/").filter((part) => part && part !== "workspaces" && !/^[0-9a-f]{8}-/i.test(part) && /^[a-z-]{1,30}$/.test(part));
  return (words.filter((word) => word !== "crm").slice(0, 2).join(" ").replace(/-/g, " ") || "Home").replace(/^./, (c) => c.toUpperCase()).slice(0, 60);
}
function deviceNow(version: string, screen: string): Details {
  const agent = navigator.userAgent;
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser";
  return { screen, version, device: window.matchMedia("(max-width: 1023.98px)").matches ? "Phone" : "Computer", browser, time: new Date().toISOString() };
}

/** "Report a problem" and "Suggest an improvement": words, one choice, up to three pictures and, for a problem, exactly what is added to it. */
export function HelpReportForm({ kind, version, onSent, onCancel }: { kind: HelpKind; version: string; onSent: () => void; onCancel: () => void }) {
  const t = useTranslations("Help"), format = useFormatter(), request = useRequest(), pathname = usePathname();
  const [text, setText] = useState(""), [weight, setWeight] = useState<typeof helpWeights[number]>("going"), [topic, setTopic] = useState<typeof helpTopics[number] | null>(null);
  const [pictures, setPictures] = useState<{ blob: Blob; url: string }[]>([]), [leftOut, setLeftOut] = useState(false), [showing, setShowing] = useState(false);
  const [details, setDetails] = useState<Details | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // Sending twice by accident makes one report.
  const key = useRef<string | null>(null), input = useRef<HTMLInputElement>(null), urls = useRef<string[]>([]);
  useEffect(() => { const timer = setTimeout(() => setDetails(deviceNow(version, screenName(pathname))), 0); return () => clearTimeout(timer); }, [version, pathname]);
  useEffect(() => { const held = urls.current; return () => held.forEach((url) => URL.revokeObjectURL(url)); }, []);

  async function choose(files: File[]) {
    setError("");
    for (const file of files.slice(0, helpLimits.pictures - pictures.length)) {
      const blob = await encodeHelpPicture(file);
      if (!blob) { setError(t("pictureRefused")); continue; }
      const url = URL.createObjectURL(blob); urls.current.push(url);
      setPictures((list) => list.length >= helpLimits.pictures ? list : [...list, { blob, url }]);
    }
  }
  async function send() {
    setBusy(true); setError("");
    key.current ??= crypto.randomUUID();
    const made = await request<{ id: string }>("/api/help/reports", { method: "POST", body: { clientKey: key.current, kind, text: text.trim(),
      ...(kind === "problem" ? { weight, ...(leftOut || !details ? {} : { details }) } : topic ? { topic } : {}) } });
    if (!made.ok) { setBusy(false); setError(made.error); return; }
    let lost = false;
    for (const picture of pictures) {
      const response = await fetch(`/api/help/reports/${made.data.id}/pictures`, { method: "POST", headers: { "Content-Type": "image/webp" }, body: picture.blob });
      if (!response.ok) lost = true;
    }
    setBusy(false);
    // The report has arrived either way; a picture that did not is said, not hidden.
    if (lost) { setError(t("pictureLost")); return; }
    onSent();
  }
  const rows = details && [[CalendarDays, "green", t("details.screen"), details.screen], [Info, "blue", t("details.version"), details.version], [Smartphone, "slate", t("details.device"), `${details.device}, ${details.browser}`],
    [Clock, "orange", t("details.time"), format.dateTime(new Date(details.time), { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })]] as const;
  return <form className="flex min-h-full flex-col gap-4" data-help-form={kind} onSubmit={(event) => { event.preventDefault(); void send(); }}>
    <label className="grid gap-2 text-sm font-semibold">{t(kind === "problem" ? "problemQuestion" : "ideaQuestion")}
      <Textarea rows={5} maxLength={helpLimits.text} value={text} onChange={(event) => setText(event.target.value)} className="min-h-32 rounded-[20px] border-0 bg-card text-base font-normal shadow-soft" aria-describedby="help-others" />
    </label>
    <p id="help-others" className="-mt-2 text-xs text-muted-foreground">{t("notOthers")}</p>
    <div className="grid gap-2"><p className="text-sm font-semibold" id="help-choice">{t(kind === "problem" ? "weightQuestion" : "topicQuestion")}</p>
      <div role="group" aria-labelledby="help-choice" className="flex flex-wrap gap-2">
        {kind === "problem" ? helpWeights.map((id) => <button key={id} type="button" aria-pressed={weight === id} className={choice(weight === id)} onClick={() => setWeight(id)}>{t(`weights.${id}`)}</button>)
          : helpTopics.map((id) => <button key={id} type="button" aria-pressed={topic === id} className={choice(topic === id)} onClick={() => setTopic(topic === id ? null : id)}>{t(`topics.${id}`)}</button>)}
      </div></div>
    <div className="grid gap-2"><p className="text-sm font-semibold">{t("pictures")}</p>
      <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
        {pictures.map((picture, index) => <li key={picture.url} className={`relative h-32 w-24 overflow-hidden ${helpCard}`} data-help-picture="">
          <img src={picture.url} alt={t("picture", { position: index + 1 })} className="size-full object-cover" />
          <button type="button" aria-label={t("removePicture", { position: index + 1 })} className="absolute end-0 top-0 flex size-11 items-start justify-end p-1.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => setPictures((list) => list.filter((one) => one !== picture))}>
            <span className="grid size-6 place-items-center rounded-full bg-foreground text-background"><X aria-hidden="true" className="size-3.5" /></span></button></li>)}
        {pictures.length < helpLimits.pictures && <li><button type="button" className={`flex h-32 w-24 flex-col items-center justify-center gap-1 px-2 text-center text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${helpCard}`} onClick={() => input.current?.click()}>
          <Plus aria-hidden="true" className="size-5" />{t("addPicture")}</button></li>}
      </ul>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-label={t("addPicture")} data-help-file=""
        onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) void choose(files); }} />
    </div>
    {kind === "problem" && <button type="button" onClick={() => setShowing(true)} data-help-details="" className={`flex min-h-16 items-center gap-3 px-4 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${helpCard}`}>
      <Tile icon={Smartphone} tone="slate" /><span className="min-w-0 flex-1"><span className="block font-semibold">{t("details.title")}</span><span className="block text-sm text-muted-foreground">{t(leftOut ? "details.leftOut" : "details.summary")}</span></span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></button>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="mt-auto flex flex-col gap-2 pt-2 lg:flex-row lg:justify-end">
      <Button type="button" variant="secondary" className="min-h-11 rounded-full px-6 max-lg:hidden" onClick={onCancel}>{t("cancel")}</Button>
      <Button type="submit" className="h-12 rounded-full px-6 lg:h-11" disabled={busy || !text.trim()}>{busy && <Spinner decorative size="sm" />}{t("send")}</Button>
    </div>
    <ResponsivePanel fit open={showing} onOpenChange={setShowing} title={t("details.title")} name="data-help-details-panel">
      {rows && <ul className={`m-0 list-none divide-y px-4 py-0 ${helpCard} ${leftOut ? "opacity-50" : ""}`}>{rows.map(([icon, tone, label, value]) => <li key={label} className="flex min-h-16 items-center gap-3">
        <Tile icon={icon} tone={tone} /><span className="min-w-0"><span className="block font-semibold">{label}</span><span className="block truncate text-sm text-muted-foreground">{value}</span></span></li>)}</ul>}
      <Button type="button" variant="secondary" className="mt-4 h-12 w-full rounded-full" onClick={() => { setLeftOut(!leftOut); setShowing(false); }}>{t(leftOut ? "details.addAgain" : "details.leaveOut")}</Button>
    </ResponsivePanel>
  </form>;
}
