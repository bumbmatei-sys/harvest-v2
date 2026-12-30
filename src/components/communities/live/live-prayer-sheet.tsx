/** Harvest-owned composition of the shared phone drawer, colour tiles and installed shadcn Textarea and Switch (design approved 23 Dec 2026). No new kit code. */
"use client";
import { useState } from "react";
import { useOnce } from "@/hooks/use-once";
import { useTranslations } from "next-intl";
import { Eye, Heart, UsersRound } from "lucide-react";
import { builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { useCrmRequest } from "@/components/crm/request";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

/**
 * Send a prayer request during a live stream (L4): the request, sharing on the prayer wall (off unless switched on) and showing the name there (off
 * unless switched on). The line above Send says who reads it and for how long, and Send waits for the tick that agrees to that private review. Only mounted where
 * the server allows collection. The text is never kept in the page after sending.
 */
export function LivePrayerSheet({ slug, eventId, className }: { slug: string; eventId: string; className?: string }) {
  const t = useTranslations("CommunityLive.prayer"), common = useTranslations("ComponentsAppShell"), request = useCrmRequest();
  const [open, setOpen] = useState(false), [body, setBody] = useState(""), [wall, setWall] = useState(false), [named, setNamed] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(false);
  const length = [...body.trim()].length, ready = length >= 1 && length <= 1000 && agreed;
  const once = useOnce(), errors = useTranslations("SaveAnswer");
  async function submit() {
    setBusy(true); setError("");
    const result = await request(`/api/communities/${slug}/live/${eventId}/prayer`, { method: "POST", headers: { "Idempotency-Key": once.key() },
      body: { body: body.trim(), identity: named ? "named" : "anonymous", privateReviewConsent: agreed, wallOptIn: wall } });
    setBusy(false);
    if (!result.ok) { setError(once.answered(result) ? errors("maybeSavedSafe") : result.status === 429 ? t("slowDown") : result.error); return; }
    once.answered(result); setBody(""); setSent(true);
  }
  const toggle = (id: string, icon: typeof Eye, tone: PhoneTone, label: string, hint: string, on: boolean, change: (value: boolean) => void) =>
    <Label htmlFor={`prayer-${id}`} className="flex min-h-16 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 py-2 font-normal last:border-b-0">
      <AppTile app={{ icon, tone }} className="size-9" />
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <Switch id={`prayer-${id}`} checked={on} onCheckedChange={change} />
    </Label>;
  return <PhoneSheet open={open} onOpenChange={(next) => { setOpen(next); if (next) { setBody(""); setWall(false); setNamed(false); setAgreed(false); setError(""); setSent(false); } else once.closed(() => {}); }}>
    <PhoneSheetTrigger asChild><Button variant="ghost" data-round="" className={cn("min-h-11 rounded-full shadow-soft", className)}><Heart aria-hidden="true" className="text-[var(--hv-tile-violet,currentColor)]" />{t("open")}</Button></PhoneSheetTrigger>
    <PhoneSheetContent fit title={t("title")} closeLabel={common("phoneBack")} className="overflow-y-auto" data-live-prayer-sheet="">
      {sent ? <div className="flex flex-col gap-4"><p role="status" className="text-sm">{t("sent")}</p><Button data-round="" className={builderMainButton} onClick={() => setOpen(false)}>{t("close")}</Button></div>
        : <form className={cn("flex flex-col gap-4 pt-1", builderFields)} onSubmit={(event) => { event.preventDefault(); if (ready && !busy) void submit(); }}>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Textarea rows={3} className="min-h-24 shrink-0 resize-none" value={body} maxLength={1000} required aria-label={t("request")} placeholder={t("request")} onChange={(event) => setBody(event.target.value)} />
          <div className="overflow-hidden rounded-2xl border bg-card">
            {toggle("wall", UsersRound, "violet", t("wall"), t("wallHint"), wall, setWall)}
            {toggle("name", Eye, "blue", t("showName"), t("showNameHint"), named, setNamed)}
          </div>
          <p className="px-1 text-xs text-muted-foreground" data-live-prayer-notice="">{t("notice")}</p>
          <Label htmlFor="prayer-consent" className="relative flex min-h-11 items-center gap-3 px-1 font-normal"><Checkbox id="prayer-consent" className="size-5 after:absolute after:inset-0 after:content-['']" checked={agreed} onCheckedChange={(value) => setAgreed(value === true)} />{t("consent")}</Label>
          <Button type="submit" data-round="" className={builderMainButton} disabled={!ready || busy}>{t(busy ? "sending" : "send")}</Button>
        </form>}
    </PhoneSheetContent>
  </PhoneSheet>;
}
