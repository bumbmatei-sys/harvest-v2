"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, Ellipsis } from "lucide-react";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRequest } from "@/hooks/use-request";

/**
 * The ••• in the project's header: a "Project options" sheet with Change status (owners and admins: Planning is the draft state, Active the live one),
 * View team, Archive or Restore (owners and admins, phones) and Back to projects. Changing status only flips the campaign's state; nothing is published or sent, and a project without its place, dates
 * and time zone is refused with the server's message.
 */
export function ProjectOptions({ tenantId, campaignId, status, canChangeStatus, canArchive, archived, teamEnabled, backHref }: {
  tenantId: string; campaignId: string; status: "draft" | "active"; canChangeStatus: boolean; canArchive: boolean; archived: boolean; teamEnabled: boolean; backHref: string;
}) {
  const t = useTranslations("CampaignProject"), c = useTranslations("Campaigns"), a = useTranslations("CampaignWizard.activate"), request = useRequest(), router = useRouter();
  const [open, setOpen] = useState(false), [step, setStep] = useState<"menu" | "status" | "archive">("menu"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function choose(next: "draft" | "active") {
    if (next === status) { setOpen(false); return; }
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/status`, { method: "POST", body: { status: next } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    setError(result.status === 409 && result.details?.issues ? a("notReady") : result.error);
  }
  async function setArchived(next: boolean) {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/archive`, { method: "POST", body: { archived: next } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    setError(result.error);
  }
  return <>
    <ShellHeaderPortal><Button type="button" variant="ghost" size="icon" className="ms-auto size-11 rounded-full lg:size-9" aria-label={t("options")} data-project-options="" onClick={() => { setStep("menu"); setError(""); setOpen(true); }}><Ellipsis aria-hidden="true" /></Button></ShellHeaderPortal>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl pb-6" data-project-sheet="">
        <SheetHeader><SheetTitle>{step === "menu" ? t("options") : step === "status" ? t("statusSheet") : t("archive")}</SheetTitle><SheetDescription className="sr-only">{t("options")}</SheetDescription></SheetHeader>
        {step === "menu" ? <ItemGroup className="px-2">
          {error && <Alert variant="destructive" role="alert" className="mx-2 w-auto"><AlertDescription>{error}</AlertDescription></Alert>}
          {canChangeStatus && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => setStep("status")}>
            <ItemContent><ItemTitle>{t("changeStatus")}</ItemTitle><ItemDescription>{c(`statuses.${status}`)}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          {teamEnabled && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => { setOpen(false); openProjectTab("team"); }}>
            <ItemContent><ItemTitle>{t("viewTeam")}</ItemTitle><ItemDescription>{t("viewTeamHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          {/* Phones only: the Completed list, where an archived project is found again, is a phone view. */}
          {canArchive && <div role="listitem" className="lg:hidden"><Item size="sm" asChild><button type="button" className="w-full text-start" disabled={busy} onClick={() => { setError(""); if (archived) void setArchived(false); else setStep("archive"); }}>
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
  </>;
}
