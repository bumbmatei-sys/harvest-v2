/** Reuse only: the shared Dialog, Card, Item, AppTile, PlatformLogo and Button. Founder-approved drawings, docs/design/reference/close-ministry (25 Dec 2026). Notes: docs/ui-sources/close-ministry.md. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, Check, ChevronLeft, File as FileIcon, Mail } from "lucide-react";
import { Illustration } from "@/components/illustration/illustration";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PlatformLogo } from "@/components/social/platform-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { useMediaQuery } from "@/hooks/use-media-query";
import { requestError } from "@/i18n/errors";
import { platformLabels } from "@/lib/social/labels";
import type { SocialPlatform } from "@/lib/social/platforms";
import { phoneSettingsQuery } from "@/lib/settings-sections";
import { bigButton } from "./shared";

type Event = { id: string; title: string; startsAt: string; timeZone: string };
type Account = { type: "mail" | "calendar" | "files" | "social"; platform: string };

const office = { mail: [Mail, "blue"], calendar: [CalendarDays, "teal"], files: [FileIcon, "slate"] } as const;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="flex w-full flex-col gap-2 text-start"><h3 className="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
    <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-soft"><ItemGroup className="gap-0">{children}</ItemGroup></Card></section>;
}
const rowClass = "min-h-16 flex-nowrap rounded-none border-x-0 border-t-0 px-3 last:border-b-0";
const pill = "min-h-11 shrink-0 rounded-full bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] px-4 text-[13px] font-semibold text-[color-mix(in_oklab,var(--primary)_65%,var(--foreground))] hover:bg-[color-mix(in_oklab,var(--primary)_18%,transparent)]";

/** After "Keep this ministry" (`?kept=1`): the pages are open again; events come back and accounts are linked again one at a time. */
export function WelcomeBack({ tenantId, name }: { tenantId: string; name: string }) {
  const t = useTranslations("MinistryClosing"), locale = useLocale(), phone = useMediaQuery(phoneSettingsQuery);
  const router = useRouter(), path = usePathname(), open = useSearchParams().get("kept") === "1";
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [attempt, setAttempt] = useState(0);
  const [events, setEvents] = useState<Event[]>([]), [accounts, setAccounts] = useState<Account[]>([]), [back, setBack] = useState<string[]>([]), [busy, setBusy] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let live = true;
    void fetch(`/api/workspaces/${tenantId}/closing`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<{ events: Event[]; accounts: Account[] }> : null).catch(() => null).then((body) => {
      if (!live) return;
      if (body) { setEvents(body.events); setAccounts(body.accounts); }
      setState(body ? "ready" : "failed");
    });
    return () => { live = false; };
  }, [open, tenantId, attempt]);
  if (!open) return null;
  const done = () => router.replace(path, { scroll: false });
  async function putBack(id: string) {
    setBusy(id); setError("");
    const response = await fetch(`/api/workspaces/${tenantId}/closing/events/${id}`, { method: "POST" }).catch(() => null);
    if (response?.ok) setBack((list) => [...list, id]);
    else { const body = await response?.json().catch(() => null) as { error?: string } | null; setError(requestError(body?.error, "Errors.somethingWentWrongPleaseTryAgain")); }
    setBusy("");
  }
  const when = (event: Event) => new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: event.timeZone }).format(new Date(event.startsAt));
  const settings = `/workspaces/${tenantId}`;
  const href = (type: Account["type"]) => type === "social" ? `${settings}/crm/people?settings=connections/social` : `${settings}/${type}`;
  return <Dialog open onOpenChange={(next) => { if (!next) done(); }}>
    <DialogContent data-welcome-back="" showCloseButton={!phone} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
      className="st-root flex max-h-[min(40rem,calc(100dvh-2rem))] w-full max-w-md flex-col gap-0 overflow-hidden p-0 outline-none max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0 max-md:pt-[env(safe-area-inset-top)]">
      <DialogDescription className="sr-only">{t("welcomeText")}</DialogDescription>
      {/* On a phone the reference's header: the grey band, the round arrow and the name; a computer keeps the window's title. */}
      {phone ? <header className="st-header phone-header-curve">
        <button type="button" className="st-round" aria-label={t("done")} onClick={done}><span className="st-round-face"><ChevronLeft aria-hidden="true" className="size-6 rtl:rotate-180" /></span></button>
        <DialogTitle asChild><h1>{name}</h1></DialogTitle>
        <span aria-hidden="true" className="size-11" />
      </header> : <div className="flex min-h-14 shrink-0 items-center justify-center px-14"><DialogTitle className="truncate text-base">{name}</DialogTitle></div>}
      <div tabIndex={0} className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto px-4 pt-3 pb-3 text-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
        <Illustration name="ministryOpen" size="md" />
        <h2 className="text-xl font-bold tracking-tight">{t("welcomeBack")}</h2>
        <p className="text-sm text-muted-foreground">{t("welcomeText")}</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {state === "failed" && <div role="alert" className="flex flex-col items-center gap-2"><p className="text-sm text-destructive">{t("loadFailed")}</p>
          <Button type="button" variant="outline" className="min-h-11 rounded-full px-5" onClick={() => { setState("loading"); setAttempt((value) => value + 1); }}>{t("tryAgain")}</Button></div>}
        {events.length > 0 && <Group title={t("cancelledEvents")}>{events.map((event) => <Item key={event.id} role="listitem" size="sm" variant="outline" className={rowClass} data-kept-event={event.id}>
          <ItemMedia><AppTile app={{ icon: CalendarDays, tone: "teal" }} /></ItemMedia>
          <ItemContent className="min-w-0"><ItemTitle className="max-w-full truncate">{event.title}</ItemTitle><span className="text-xs text-muted-foreground">{when(event)}</span></ItemContent>
          <ItemActions>{back.includes(event.id) ? <span role="status" className="flex min-h-11 items-center gap-1 px-2 text-[13px] font-semibold text-success"><Check aria-hidden="true" className="size-4" />{t("back")}</span>
            : <Button type="button" variant="secondary" data-round="" className={pill} disabled={busy !== ""} aria-label={t("putBackName", { name: event.title })} onClick={() => void putBack(event.id)}>{t("putBack")}</Button>}</ItemActions>
        </Item>)}</Group>}
        {accounts.length > 0 && <Group title={t("connectedAccounts")}>{accounts.map((account, index) => {
          const label = account.type === "social" ? platformLabels[account.platform as SocialPlatform] ?? account.platform : t(account.type);
          return <Item key={`${account.type}-${account.platform}-${index}`} role="listitem" size="sm" variant="outline" className={rowClass}>
            <ItemMedia>{account.type === "social" ? <span className="grid size-8 place-items-center"><PlatformLogo colored platform={account.platform as SocialPlatform} className="size-6" /></span> : <AppTile app={{ icon: office[account.type][0], tone: office[account.type][1] }} />}</ItemMedia>
            <ItemContent className="min-w-0"><ItemTitle className="max-w-full truncate">{label}</ItemTitle></ItemContent>
            <ItemActions><Button asChild variant="secondary" data-round="" className={pill}><Link href={href(account.type)} prefetch={false} aria-label={t("linkAgainName", { name: label })}>{t("linkAgain")}</Link></Button></ItemActions>
          </Item>;
        })}</Group>}
      </div>
      <div className="shrink-0 px-4 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]"><Button type="button" className={bigButton} onClick={done}>{t("done")}</Button></div>
    </DialogContent>
  </Dialog>;
}
