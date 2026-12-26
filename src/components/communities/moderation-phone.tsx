/** Moderation on a phone as the founder drew it (docs/design/reference/community-people/points-moderation): cards with their two answers, and what to do about a person in one drawer. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Clock, MessageSquare, MoreHorizontal, UserCheck, Volume2, X, type LucideIcon } from "lucide-react";
import { builderMainButton } from "@/components/builder/builder-phone";
import { InitialsCircle } from "@/components/initials-circle";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { moderationLimits, muteDays } from "@/lib/moderation";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";
import type { ModerationMember } from "@/server/community-moderation";

export const moderationCard = "overflow-hidden rounded-[18px] border border-border bg-card shadow-soft";
const answer = "min-h-12 flex-1 rounded-full text-base font-semibold";

/** One thing waiting for a host: who, where and what, then its two answers. `open` shows the rest. */
export function PhoneItemCard({ name, face, where, badge, text, open, openLabel, children }: {
  name: string; /** The name as written, empty when there is none: the circle then shows a person, not the letters of the fallback word. */ face: string; where: string; badge: string; text: string; open?: () => void; openLabel?: string; children: React.ReactNode;
}) {
  const body = <>
    <span className="flex items-center gap-3"><InitialsCircle name={face} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{name}</span><span className="block truncate text-xs text-muted-foreground" suppressHydrationWarning>{where}</span></span>
      <Badge variant="secondary" className="h-auto shrink-0 whitespace-normal">{badge}</Badge></span>
    {text && <span className="line-clamp-3 text-base break-words">{text}</span>}
  </>;
  const shape = "grid w-full gap-2 p-3 text-start";
  return <li className={moderationCard} data-moderation-item="">
    {open ? <button type="button" aria-label={openLabel} onClick={open} className={cn(shape, "outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50")}>{body}</button> : <div className={shape}>{body}</div>}
    <div className="flex gap-3 px-3 pb-3">{children}</div>
  </li>;
}

export function PhoneAnswer({ main, label, disabled, onClick, children }: { main?: boolean; label?: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return <Button type="button" data-round="" variant={main ? "default" : "secondary"} className={answer} disabled={disabled} aria-label={label} onClick={onClick}>{children}</Button>;
}

function Choice({ icon, tone, title, detail, end, danger, onClick }: { icon: LucideIcon; tone: PhoneTone; title: string; detail?: string; end?: React.ReactNode; danger?: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 border-b border-[var(--hv-row-line)] px-3 py-2 text-start outline-none last:border-b-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
    <AppTile app={{ icon, tone }} className="size-10" />
    <span className="min-w-0 flex-1"><span className={cn("block text-base font-medium", danger && "text-destructive")}>{title}</span>{detail && <span className="block text-sm text-muted-foreground">{detail}</span>}</span>
    {end}
  </button>;
}

export type MemberMove = { action: "mute"; days: number } | { action: "unmute" | "unban" };

/** What to do about a person: warn (their words written here), mute for a chosen time, remove, or let back in. Each asks what it asks for on a computer. */
export function PhoneMemberSheet({ member, allowed, canUnban, note, busy, error, onClose, onMove, onWarn, onRemove }: {
  member: ModerationMember | null; allowed: boolean; canUnban: boolean; /** Said under the choices: since when, and earlier warnings. */ note: string; busy: boolean; /** Why the last answer did not go through. */ error: string;
  onClose: () => void; onMove: (move: MemberMove) => void; /** Resolves to whether the warning was sent; until then the words stay. */ onWarn: (reason: string) => Promise<boolean>; onRemove: () => void;
}) {
  const t = useTranslations("Moderation"), [step, setStep] = useState<"menu" | "warn" | "mute">("menu"), [reason, setReason] = useState("");
  const name = member?.name.trim() || t("unnamed");
  const close = () => { setStep("menu"); setReason(""); onClose(); };
  return <PhoneSheet open={member !== null} onOpenChange={(open) => { if (!open) close(); }}>
    <PhoneSheetContent fit title={name} closeLabel={t("dm.close")} className="overflow-y-auto" data-member-sheet="">
      {member && <div className="grid gap-3">
        {step === "menu" && <>
          {member.status === "active" && allowed && <>
            <div className={moderationCard}>
              <Choice icon={MessageSquare} tone="blue" title={t("sendWarning")} detail={t("sendWarningDetail", { name })} onClick={() => setStep("warn")} />
              <Choice icon={Clock} tone="orange" title={t("muteTitle")} detail={t("muteDetail", { name })} end={<ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />} onClick={() => setStep("mute")} />
              {member.mutedUntil && <Choice icon={Volume2} tone="green" title={t("unmute")} onClick={() => { close(); onMove({ action: "unmute" }); }} />}
            </div>
            <div className={moderationCard}><Choice icon={X} tone="rose" danger title={t("ban")} detail={t("removeDetail", { name })} onClick={() => { close(); onRemove(); }} /></div>
          </>}
          {canUnban && <div className={moderationCard}><Choice icon={UserCheck} tone="green" title={t("unban")} onClick={() => { close(); onMove({ action: "unban" }); }} /></div>}
          <p className="px-1 text-sm text-muted-foreground">{note}</p>
        </>}
        {step === "mute" && <div className={moderationCard}>{muteDays.map((days) => <Choice key={days} icon={Clock} tone="orange" title={t("mute", { days })} end={<Check aria-hidden="true" className="invisible size-4" />} onClick={() => { close(); onMove({ action: "mute", days }); }} />)}</div>}
        {step === "warn" && <>
          <label htmlFor="phone-warn" className="px-1 text-sm font-medium">{t("warnReason")}</label>
          <Textarea id="phone-warn" rows={4} value={reason} maxLength={moderationLimits.warning} onChange={(event) => setReason(event.target.value)} />
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="button" data-round="" className={builderMainButton} disabled={busy || !reason.trim()} onClick={() => void onWarn(reason.trim()).then((sent) => { if (sent) close(); })}>{t("warnSend")}</Button>
        </>}
      </div>}
    </PhoneSheetContent>
  </PhoneSheet>;
}

export function PhoneMemberRow({ name, face, detail, label, onOpen }: { name: string; face: string; detail: string; label: string; onOpen?: () => void }) {
  return <li className="flex min-h-16 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 py-2 last:border-b-0" data-member-row="">
    <InitialsCircle name={face} />
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{name}</span><span className="block truncate text-xs text-muted-foreground" suppressHydrationWarning>{detail}</span></span>
    {onOpen && <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label={label} onClick={onOpen}><MoreHorizontal aria-hidden="true" /></Button>}
  </li>;
}
