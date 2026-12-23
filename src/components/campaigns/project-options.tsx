"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronRight, Ellipsis, Pin, PinOff, Plus, UsersRound } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { notify } from "@/lib/toast";
import { useHomePin } from "@/components/home/use-home-pin";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { NextStep, NextStepForm } from "@/components/next-step/next-step";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import type { NextStepAction } from "@/lib/next-step";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRequest } from "@/hooks/use-request";

/**
 * The ••• in the project's header: a "Project options" sheet with Change status (owners and admins: Planning is the draft state, Active the live one),
 * View team, Archive or Restore (owners and admins) and Back to projects. Changing status only flips the campaign's state; nothing is published or sent, and a project without its place, dates
 * and time zone is refused with the server's message.
 */
export function ProjectOptions({ tenantId, campaignId, status, canChangeStatus, canArchive, archived, teamEnabled, backHref, pinned, next = [] }: {
  tenantId: string; campaignId: string; status: "draft" | "active"; canChangeStatus: boolean; canArchive: boolean; archived: boolean; teamEnabled: boolean; backHref: string; pinned: boolean; /** "Next step" entries: a button beside ••• on a computer, first in the sheet on a phone. */ next?: NextStepAction[];
}) {
  const n = useTranslations("NextStep"), [stepping, setStepping] = useState<NextStepAction | null>(null);
  const t = useTranslations("CampaignProject"), c = useTranslations("Campaigns"), a = useTranslations("CampaignWizard.activate"), request = useRequest(), router = useRouter();
  const [open, setOpen] = useState(false), [step, setStep] = useState<"menu" | "status" | "archive">("menu"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const pin = useHomePin(tenantId, "project", campaignId, pinned);
  async function choose(next: "draft" | "active", fail: (message: string) => void = setError) {
    if (next === status) { setOpen(false); return; }
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/status`, { method: "POST", body: { status: next } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    fail(result.status === 409 && result.details?.issues ? a("notReady") : result.error);
  }
  async function setArchived(next: boolean, fail: (message: string) => void = setError) {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/archive`, { method: "POST", body: { archived: next } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    fail(result.error);
  }
  const [confirming, setConfirming] = useState(false);
  if (desktop) {
    const fail = (message: string) => notify.error(message);
    return <>
      <ShellHeaderPortal><div className="ms-auto flex items-center gap-2"><NextStep tenantId={tenantId} actions={next} className="h-9 min-h-9" /><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" aria-label={t("options")} data-project-options=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56" data-project-menu="">
          {canChangeStatus && <><DropdownMenuLabel>{t("changeStatus")}</DropdownMenuLabel>
            {(["draft", "active"] as const).map((value) => <DropdownMenuItem key={value} disabled={busy} onSelect={() => void choose(value, fail)}><Check aria-hidden="true" className={value === status ? undefined : "invisible"} />{c(`statuses.${value}`)}</DropdownMenuItem>)}
            <DropdownMenuSeparator /></>}
          {teamEnabled && <DropdownMenuItem onSelect={() => openProjectTab("team")}><UsersRound aria-hidden="true" />{t("viewTeam")}</DropdownMenuItem>}
          <DropdownMenuItem data-pin-home="" disabled={pin.busy} onSelect={() => pin.toggle()}>{pin.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pin.label}</DropdownMenuItem>
          {canArchive && (archived
            ? <DropdownMenuItem disabled={busy} onSelect={() => void setArchived(false, fail)}><ArchiveRestore aria-hidden="true" />{t("restore")}</DropdownMenuItem>
            : <DropdownMenuItem onSelect={() => setConfirming(true)}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>)}
          <DropdownMenuItem asChild><Link href={backHref}><ArrowLeft aria-hidden="true" />{t("backToProjects")}</Link></DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu></div></ShellHeaderPortal>
      <ConfirmDialog tone="neutral" open={confirming} onOpenChange={setConfirming} title={t("archive")} description={t("archiveConsequence")} cancelLabel={t("cancel")} confirmLabel={t("archive")}
        onConfirm={async () => { let failure = ""; await setArchived(true, (message) => { failure = message; }); return failure || undefined; }} />
    </>;
  }
  return <>
    <ShellHeaderPortal><PhoneRoundButton label={t("options")} className="ms-auto" data-project-options="" onClick={() => { setStep("menu"); setError(""); setOpen(true); }}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></ShellHeaderPortal>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent fit side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl pb-6" data-project-sheet="">
        <SheetHeader><SheetTitle>{step === "menu" ? t("options") : step === "status" ? t("statusSheet") : t("archive")}</SheetTitle><SheetDescription className="sr-only">{t("options")}</SheetDescription></SheetHeader>
        {step === "menu" && next.length > 0 && <section aria-label={n("button")} className="border-b px-2 pb-2">
          <h3 className="px-3 pb-1 text-xs font-medium text-muted-foreground">{n("button")}</h3>
          <ItemGroup>{next.map((action) => !("href" in action) && <div key={action.label} role="listitem"><Item size="sm" asChild><button type="button" className="min-h-11 w-full text-start" data-project-next={action.label} onClick={() => { setOpen(false); setStepping(action); }}>
            <ItemContent><ItemTitle>{n(`actions.${action.label}`)}</ItemTitle></ItemContent><ItemActions><Plus className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>)}</ItemGroup>
        </section>}
        {step === "menu" ? <ItemGroup className="px-2">
          {error && <Alert variant="destructive" role="alert" className="mx-2 w-auto"><AlertDescription>{error}</AlertDescription></Alert>}
          {canChangeStatus && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => setStep("status")}>
            <ItemContent><ItemTitle>{t("changeStatus")}</ItemTitle><ItemDescription>{c(`statuses.${status}`)}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          {teamEnabled && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => { setOpen(false); openProjectTab("team"); }}>
            <ItemContent><ItemTitle>{t("viewTeam")}</ItemTitle><ItemDescription>{t("viewTeamHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" data-pin-home="" disabled={pin.busy} onClick={() => { setOpen(false); pin.toggle(); }}>
            <ItemContent><ItemTitle>{pin.label}</ItemTitle></ItemContent></button></Item></div>
          {canArchive && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" disabled={busy} onClick={() => { setError(""); if (archived) void setArchived(false); else setStep("archive"); }}>
            <ItemContent><ItemTitle>{archived ? t("restore") : t("archive")}</ItemTitle><ItemDescription>{archived ? t("restoreHint") : t("archiveHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          <div role="listitem"><Item size="sm" asChild><Link href={backHref}>
            <ItemContent><ItemTitle>{t("backToProjects")}</ItemTitle><ItemDescription>{t("backHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></Link></Item></div>
        </ItemGroup> : step === "archive" ? <div className="space-y-3 px-4">
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <p className="text-sm text-muted-foreground">{t("archiveConsequence")}</p>
          <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void setArchived(true)}>{t("archive")}</Button>
          <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => { setError(""); setStep("menu"); }}>{t("cancel")}</Button>
        </div> : <div className="space-y-2 px-4">
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {(["draft", "active"] as const).map((value) => <Button key={value} type="button" variant={value === status ? "default" : "outline"} className="min-h-11 w-full" disabled={busy} aria-pressed={value === status} onClick={() => void choose(value)}>{c(`statuses.${value}`)}</Button>)}
        </div>}
      </SheetContent>
    </Sheet>
    {stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />}
  </>;
}
