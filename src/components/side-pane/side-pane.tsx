"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Bot, Flag, Maximize2, UserRound, X, type LucideIcon, Sparkles } from "lucide-react";
import { useHydrated } from "@/hooks/use-hydrated";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import type { SidePaneTarget, SidePaneView } from "@/lib/side-pane";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CampaignPaneView, PersonPaneView } from "./record-views";
import { useSidePane } from "./side-pane-context";

// The assistant's code loads only when its view is opened, which only happens while the server-side switch is on.
const AssistantPanel = dynamic(() => import("@/components/assistant/assistant-panel").then((module) => module.AssistantPanel), { ssr: false });

type ViewProps = { tenantId: string; id: string; onHeading: (name: string | null) => void };
/** How each registered view is framed: its kind label and icon, its full page (record views) and its content. */
const frames: Record<SidePaneView, { label: "person" | "campaign" | "assistant"; icon: LucideIcon; page?: (tenantId: string, id: string) => string; Content?: (props: ViewProps) => React.ReactNode }> = {
  person: { label: "person", icon: UserRound, page: (tenantId, id) => `/workspaces/${tenantId}/crm/people/${id}`, Content: PersonPaneView },
  campaign: { label: "campaign", icon: Flag, page: (tenantId, id) => `/workspaces/${tenantId}/campaigns/${id}`, Content: CampaignPaneView },
  assistant: { label: "assistant", icon: Bot },
};

/**
 * The shared right-hand side pane of the AppShell (Phase 0 S5), the shell-level form of the editor's preview panel: from 1024px it docks beside
 * the page and the page narrows to make room (Studio Admin floating surfaces); on phones it is a full-screen view with the round back button and
 * the title pill of the phone header, no breadcrumbs. What it shows comes from the address (`?pane=`), so Back closes it and a reload keeps it.
 */
export function SidePane() {
  const pane = useSidePane();
  const t = useTranslations("SidePane");
  const hydrated = useHydrated(), wide = useMediaQuery("(min-width: 1024px)");
  const headingId = useId();
  const [heading, setHeading] = useState<{ key: string; name: string | null }>({ key: "", name: null });
  const aside = useRef<HTMLElement>(null);
  const target = pane?.target ?? null, tenantId = pane?.tenantId;
  const key = target ? `${target.view}.${target.id ?? ""}` : "";
  const onHeading = useCallback((name: string | null) => setHeading({ key, name }), [key]);
  const name = heading.key === key ? heading.name : null;
  const shown = Boolean(hydrated && target && tenantId);

  // Desktop: focus moves into the pane when it opens and back to the button that opened it when it closes (the phone sheet does this itself).
  const was = useRef(false);
  useEffect(() => {
    if (!wide || was.current === shown) { was.current = shown; return; }
    was.current = shown;
    if (shown) aside.current?.querySelector<HTMLElement>("[data-side-pane-heading]")?.focus();
    else { const opener = pane?.opener.current; (opener?.isConnected ? opener : document.querySelector<HTMLElement>("#main-content"))?.focus(); }
  }, [shown, wide, pane?.opener]);

  if (!pane || !shown || !target || !tenantId) return null;
  const frame = frames[target.view];
  const label = t(frame.label);
  const page = frame.page && target.id && name ? frame.page(tenantId, target.id) : null;
  const close = wide
    ? <Button type="button" variant="ghost" size="icon" data-side-pane-close aria-label={t("close")} onClick={pane.close} className="size-8"><X aria-hidden="true" /></Button>
    : <PhoneRoundButton label={t("back")} data-side-pane-close onClick={pane.close}><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>;
  const body = target.view === "assistant"
    ? <AssistantPanel {...(wide ? { close } : { back: close })} headingId={headingId} />
    : <>
      {wide
        ? <header className="flex h-12 shrink-0 items-center gap-2 border-b pr-2 pl-4">
          <frame.icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <h2 id={headingId} tabIndex={-1} data-side-pane-heading className="min-w-0 flex-1 truncate text-sm font-medium outline-none">{label}</h2>
          {page && <Button asChild variant="ghost" size="icon" className="size-8"><Link href={page} aria-label={t("openFullPage")} title={t("openFullPage")} data-side-pane-full-page><Maximize2 aria-hidden="true" /></Link></Button>}
          {close}
        </header>
        : <header className="flex min-h-10 shrink-0 items-center gap-[9px] px-3.5 pt-2 pb-3">
          {close}
          <div className="flex min-w-0 flex-1 justify-center"><span className="inline-flex h-8 min-w-0 max-w-full items-center rounded-full bg-muted px-3 text-xs font-medium"><span className="truncate">{label}</span></span></div>
          {page ? <PhoneRoundButton asChild label={t("openFullPage")}><Link href={page} data-side-pane-full-page><Maximize2 aria-hidden="true" className="size-[18px]" /></Link></PhoneRoundButton>
            : <span aria-hidden="true" className="size-11 shrink-0" />}
        </header>}
      <div data-side-pane-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {frame.Content && target.id && <frame.Content key={key} tenantId={tenantId} id={target.id} onHeading={onHeading} />}
      </div>
    </>;

  if (wide) return <aside ref={aside} aria-labelledby={headingId} data-side-pane data-side-pane-view={target.view}
    onKeyDown={(event) => {
      // Menus opened from the pane are portalled; their Escape bubbles here through React and must only close the menu.
      if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) { event.preventDefault(); pane.close(); }
    }}
    className="my-2 mr-2 flex w-80 shrink-0 flex-col overflow-hidden rounded-xl border bg-background xl:w-96 2xl:w-md">
    {body}
  </aside>;
  return <Sheet open onOpenChange={(open) => { if (!open) pane.close(); }}>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} data-side-pane data-side-pane-view={target.view}
      onCloseAutoFocus={(event) => { const opener = pane.opener.current; if (opener?.isConnected) { event.preventDefault(); opener.focus(); } }}
      className={cn("h-dvh w-full gap-0 bg-background p-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] sm:max-w-full")}>
      <SheetTitle className="sr-only">{label}</SheetTitle>
      {body}
    </SheetContent>
  </Sheet>;
}

/** The shell header's assistant button: shown only while the assistant switch is on and a ministry is open. */
/** `phone`: the header's plain 37px icon (sparkles) between the bell and search on the phone (founder's People reference); otherwise the desktop header's robot button. */
export function SidePaneAssistantButton({ className, phone = false }: { className?: string; phone?: boolean }) {
  const pane = useSidePane();
  const t = useTranslations("SidePane");
  if (!pane?.switches.assistant || !pane.tenantId) return null;
  const target: SidePaneTarget = { view: "assistant" };
  const active = pane.target?.view === "assistant";
  return <Button type="button" variant="ghost" size="icon-responsive" data-assistant-open aria-pressed={active} aria-label={t("assistant")} title={t("assistant")}
    onClick={(event) => { if (active) pane.close(); else pane.open(target, event.currentTarget); }}
    className={cn("shrink-0", active && "bg-accent", phone && "relative isolate size-11 rounded-[12px] p-0 hover:bg-transparent lg:hidden [&_svg]:size-[21px] before:absolute before:inset-[3.5px] before:-z-10 before:rounded-[12px] hover:before:bg-[var(--hv-icon-hover)]", className)}>
    {phone ? <Sparkles aria-hidden="true" /> : <Bot aria-hidden="true" />}
  </Button>;
}
