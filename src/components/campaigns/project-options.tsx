"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Ellipsis } from "lucide-react";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { moduleKeys, pageTools } from "@/lib/campaign-wizard";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useRequest } from "@/hooks/use-request";

/**
 * The ••• in the project's header: a "Project options" sheet with Change status (owners and admins: Planning is the draft state, Active the live one),
 * View team and Back to projects. Changing status only flips the campaign's state; nothing is published or sent, and a project without its place, dates
 * and time zone is refused with the server's message.
 */
export function ProjectOptions({ tenantId, campaignId, status, canChangeStatus, teamEnabled, tools, usedTools, canChangeTools, backHref }: {
  tenantId: string; campaignId: string; status: "draft" | "active"; canChangeStatus: boolean; teamEnabled: boolean; tools: string[] | null; /** Tools that already hold something: shown whatever the list says. */ usedTools: string[]; canChangeTools: boolean; backHref: string;
}) {
  const t = useTranslations("CampaignProject"), c = useTranslations("Campaigns"), a = useTranslations("CampaignWizard.activate"), m = useTranslations("CampaignWizard.modules"), request = useRequest(), router = useRouter();
  const [open, setOpen] = useState(false), [step, setStep] = useState<"menu" | "status" | "tools">("menu"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  // Null keeps everything on; the other tools a project was made with stay as they are.
  const [chosen, setChosen] = useState<string[]>([]);
  async function saveTools() {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/tools`, { method: "PUT", body: { modules: chosen } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    setError(result.error);
  }
  const show = () => { setStep("menu"); setError(""); setOpen(true); };
  async function choose(next: "draft" | "active") {
    if (next === status) { setOpen(false); return; }
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/status`, { method: "POST", body: { status: next } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    setError(result.status === 409 && result.details?.issues ? a("notReady") : result.error);
  }
  return <>
    {/* A phone uses the shared round header button, so the header keeps its height when the button arrives. */}
    <ShellHeaderPortal><div className="ms-auto flex shrink-0">
      <PhoneRoundButton label={t("options")} data-project-options="" className="lg:hidden" onClick={show}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>
      <Button type="button" variant="ghost" size="icon" className="size-9 rounded-full max-lg:hidden" aria-label={t("options")} onClick={show}><Ellipsis aria-hidden="true" /></Button>
    </div></ShellHeaderPortal>
    <PhoneSheet open={open} onOpenChange={setOpen}>
      <PhoneSheetContent fit title={t(step === "menu" ? "options" : step === "tools" ? "tools" : "statusSheet")} closeLabel={t("close")} className="overflow-y-auto" data-project-sheet="">
        {step === "menu" ? <ItemGroup>
          {canChangeStatus && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => setStep("status")}>
            <ItemContent><ItemTitle>{t("changeStatus")}</ItemTitle><ItemDescription>{c(`statuses.${status}`)}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          {canChangeTools && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => { setChosen(tools ?? [...moduleKeys]); setStep("tools"); }}>
            <ItemContent><ItemTitle>{t("tools")}</ItemTitle><ItemDescription>{t("toolsHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          {teamEnabled && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => { setOpen(false); openProjectTab("team"); }}>
            <ItemContent><ItemTitle>{t("viewTeam")}</ItemTitle><ItemDescription>{t("viewTeamHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>}
          <div role="listitem"><Item size="sm" asChild><Link href={backHref}>
            <ItemContent><ItemTitle>{t("backToProjects")}</ItemTitle><ItemDescription>{t("backHint")}</ItemDescription></ItemContent><ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></Link></Item></div>
        </ItemGroup> : step === "tools" ? <div className="space-y-2">
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <div className="divide-y">{pageTools.map((key) => { const held = usedTools.includes(key);
            return <Label key={key} className="flex min-h-11 items-center justify-between gap-3 py-1 text-sm font-normal"><span>{m(key)}{held && <span className="block text-xs text-muted-foreground">{t("toolHasData")}</span>}</span>
              <Switch aria-label={m(key)} checked={held || chosen.includes(key)} disabled={busy || held} onCheckedChange={(on) => setChosen((list) => on ? [...list, key] : list.filter((item) => item !== key))} /></Label>; })}</div>
          <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void saveTools()}>{t("toolsSave")}</Button>
        </div> : <div className="space-y-2">
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {/* The chosen status is a soft fill with a check, not the primary action's blue. */}
          {(["draft", "active"] as const).map((value) => <Button key={value} type="button" variant={value === status ? "secondary" : "outline"} className="min-h-11 w-full" disabled={busy} aria-pressed={value === status} onClick={() => void choose(value)}>{value === status && <Check aria-hidden="true" />}{c(`statuses.${value}`)}</Button>)}
        </div>}
      </PhoneSheetContent>
    </PhoneSheet>
  </>;
}
