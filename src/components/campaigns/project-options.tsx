"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, Ellipsis, Plus } from "lucide-react";
import { NextStepForm } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRequest } from "@/hooks/use-request";

/**
 * The ••• in the project's header: a "Project options" sheet with Change status (owners and admins: Planning is the draft state, Active the live one),
 * View team and Back to projects. Changing status only flips the campaign's state; nothing is published or sent, and a project without its place, dates
 * and time zone is refused with the server's message.
 */
export function ProjectOptions({ tenantId, campaignId, status, canChangeStatus, teamEnabled, backHref, next = [] }: {
  tenantId: string; campaignId: string; status: "draft" | "active"; canChangeStatus: boolean; teamEnabled: boolean; backHref: string; /** "Next step" entries, shown first on a phone. */ next?: NextStepAction[];
}) {
  const n = useTranslations("NextStep"), [stepping, setStepping] = useState<NextStepAction | null>(null);
  const t = useTranslations("CampaignProject"), c = useTranslations("Campaigns"), a = useTranslations("CampaignWizard.activate"), request = useRequest(), router = useRouter();
  const [open, setOpen] = useState(false), [step, setStep] = useState<"menu" | "status">("menu"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function choose(next: "draft" | "active") {
    if (next === status) { setOpen(false); return; }
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/status`, { method: "POST", body: { status: next } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    setError(result.status === 409 && result.details?.issues ? a("notReady") : result.error);
  }
  return <>
    <ShellHeaderPortal><Button type="button" variant="ghost" size="icon" className="ms-auto size-11 rounded-full lg:size-9" aria-label={t("options")} data-project-options="" onClick={() => { setStep("menu"); setError(""); setOpen(true); }}><Ellipsis aria-hidden="true" /></Button></ShellHeaderPortal>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent fit side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl pb-6" data-project-sheet="">
        <SheetHeader><SheetTitle>{step === "menu" ? t("options") : t("statusSheet")}</SheetTitle><SheetDescription className="sr-only">{t("options")}</SheetDescription></SheetHeader>
        {step === "menu" ? <ItemGroup className="px-2">
          {next.map((action) => !("href" in action) && <div key={action.label} role="listitem" className="lg:hidden"><Item size="sm" asChild><button type="button" className="min-h-11 w-full text-start" data-project-next={action.label} onClick={() => { setOpen(false); setStepping(action); }}>
            <ItemContent><ItemTitle>{n(`actions.${action.label}`)}</ItemTitle></ItemContent><ItemActions><Plus className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>)}
          {canChangeStatus && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => setStep("status")}>
            <ItemContent><ItemTitle>{t("changeStatus")}</ItemTitle><ItemDescription>{c(`statuses.${status}`)}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          {teamEnabled && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => { setOpen(false); openProjectTab("team"); }}>
            <ItemContent><ItemTitle>{t("viewTeam")}</ItemTitle><ItemDescription>{t("viewTeamHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          <div role="listitem"><Item size="sm" asChild><Link href={backHref}>
            <ItemContent><ItemTitle>{t("backToProjects")}</ItemTitle><ItemDescription>{t("backHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></Link></Item></div>
        </ItemGroup> : <div className="space-y-2 px-4">
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {(["draft", "active"] as const).map((value) => <Button key={value} type="button" variant={value === status ? "default" : "outline"} className="min-h-11 w-full" disabled={busy} aria-pressed={value === status} onClick={() => void choose(value)}>{c(`statuses.${value}`)}</Button>)}
        </div>}
      </SheetContent>
    </Sheet>
    {stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />}
  </>;
}
