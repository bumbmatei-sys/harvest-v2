"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronRight, Ellipsis, Images, NotebookPen, Pencil, Pin, PinOff, Plus, SlidersHorizontal, UsersRound } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EditProjectSheet, type ProjectDetails } from "@/components/campaigns/edit-project";
import { useHomePin } from "@/components/home/use-home-pin";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { NextStep, NextStepForm } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { moduleKeys, pageTools } from "@/lib/campaign-wizard";
import { notify } from "@/lib/toast";

type Step = "menu" | "status" | "tools" | "archive";

/**
 * The ••• in the project's header. A phone opens the shared drawer: Change status (owners and admins: Planning is the draft state, Active the live one),
 * Tools, View team, pin, Archive or Restore and Back to projects. From 1024px it is a menu, and Tools opens as a centred dialog. Changing status only
 * flips the campaign's state; nothing is published or sent, and a project without its place, dates and time zone is refused with the server's message.
 */
export function ProjectOptions({ tenantId, campaignId, status, canChangeStatus, canArchive, archived, teamEnabled, tools, usedTools, canChangeTools, backHref, pinned, next = [], openWork, details, ministryZone, canReport = false, tripAlbumHref = null }: {
  tenantId: string; campaignId: string; status: "draft" | "active"; canChangeStatus: boolean; canArchive: boolean; archived: boolean; teamEnabled: boolean;
  tools: string[] | null; /** Tools that already hold something: shown whatever the list says. */ usedTools: string[]; canChangeTools: boolean; backHref: string; pinned: boolean; details: ProjectDetails; ministryZone: string; /** This person may write articles: "Write a mission report" comes first. */ canReport?: boolean; /** Set for a person on this trip's team: their own photos. */ tripAlbumHref?: string | null; /** "Next step" entries: a button beside ••• on a computer, first in the drawer on a phone. */ next?: NextStepAction[];
  /** What is still open, as far as this person may see it: shown before archiving, which closes none of it. */ openWork?: { tasks: number; followUps: number };
}) {
  const n = useTranslations("NextStep"), [stepping, setStepping] = useState<NextStepAction | null>(null);
  const t = useTranslations("CampaignProject"), c = useTranslations("Campaigns"), a = useTranslations("CampaignWizard.activate"), m = useTranslations("CampaignWizard.modules"), request = useRequest(), router = useRouter();
  const [open, setOpen] = useState(false), [step, setStep] = useState<Step>("menu"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const stillOpen = [openWork?.tasks ? t("openTasks", { count: openWork.tasks }) : "", openWork?.followUps ? t("openFollowUps", { count: openWork.followUps }) : ""].filter(Boolean);
  const consequence = stillOpen.length ? `${t("stillOpen", { what: stillOpen.join(", ") })} ${t("archiveConsequence")}` : t("archiveConsequence");
  const pin = useHomePin(tenantId, "project", campaignId, pinned);
  // Null keeps everything on; the other tools a project was made with stay as they are.
  const [chosen, setChosen] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  // "Edit project" opens its own drawer; a refused activation opens it too, with why.
  const [editingDetails, setEditingDetails] = useState<{ note?: string } | null>(null);
  const editDetails = (note?: string) => { setOpen(false); setEditingDetails({ note }); };
  const show = () => { setStep("menu"); setError(""); setOpen(true); };
  const editTools = () => { setChosen(tools ?? [...moduleKeys]); setError(""); setStep("tools"); setOpen(true); };
  async function send(path: string, method: "POST" | "PUT", body: unknown, fail: (message: string) => void, refused?: string) {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/${path}`, { method, body });
    setBusy(false);
    if (result.ok) { setOpen(false); router.refresh(); return; }
    if (refused && canChangeStatus && result.status === 409 && result.details?.issues) { editDetails(refused); return; }
    fail(refused && result.status === 409 && result.details?.issues ? refused : result.error);
  }
  async function choose(next: "draft" | "active", fail: (message: string) => void = setError) {
    if (next === status) { setOpen(false); return; }
    await send("status", "POST", { status: next }, fail, a("notReady"));
  }
  /** A draft article linked to this project, opened in the editor. */
  async function report() {
    setBusy(true); setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/blog/posts`, { method: "POST", body: { campaignId } });
    setBusy(false);
    if (result.ok) { setOpen(false); router.push(`/workspaces/${tenantId}/blog/${result.data.id}`); return; }
    if (desktop) notify.error(result.error); else setError(result.error);
  }
  const setArchived = (next: boolean, fail: (message: string) => void = setError) => send("archive", "POST", { archived: next }, fail);
  const problem = error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>;
  const chevron = <ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions>;
  const fail = (message: string) => notify.error(message);
  const sheet = <PhoneSheet open={open} onOpenChange={setOpen}>
    <PhoneSheetContent fit title={t(step === "menu" ? "options" : step === "status" ? "statusSheet" : step === "tools" ? "tools" : "archive")} closeLabel={t("close")} className="overflow-y-auto" data-project-sheet="">
      {step === "menu" ? <ItemGroup>
        {problem}
        {canReport && <div role="listitem"><Item size="sm" asChild><button type="button" className="min-h-11 w-full text-start" disabled={busy} data-project-report="" onClick={() => void report()}>
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><NotebookPen className="size-5" /></span>
          <ItemContent><ItemTitle>{t("writeReport")}</ItemTitle><ItemDescription>{t("writeReportHint")}</ItemDescription></ItemContent>{chevron}</button></Item></div>}
        {next.map((action) => !("href" in action) && <div key={action.label} role="listitem"><Item size="sm" asChild><button type="button" className="min-h-11 w-full text-start" data-project-next={action.label} onClick={() => { setOpen(false); setStepping(action); }}>
          <ItemContent><ItemTitle>{n(`actions.${action.label}`)}</ItemTitle></ItemContent><ItemActions><Plus className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions></button></Item></div>)}
        {tripAlbumHref && <div role="listitem"><Item size="sm" asChild><Link href={tripAlbumHref} data-project-trip-album="">
          <ItemContent><ItemTitle>{t("tripAlbum")}</ItemTitle><ItemDescription>{t("tripAlbumHint")}</ItemDescription></ItemContent>{chevron}</Link></Item></div>}
        {canChangeStatus && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => setStep("status")}>
          <ItemContent><ItemTitle>{t("changeStatus")}</ItemTitle><ItemDescription>{c(`statuses.${status}`)}</ItemDescription></ItemContent>{chevron}</button></Item></div>}
        {canChangeStatus && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" data-project-edit-open="" onClick={() => editDetails()}>
          <ItemContent><ItemTitle>{t("editProject")}</ItemTitle></ItemContent>{chevron}</button></Item></div>}
        {canChangeTools && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={editTools}>
          <ItemContent><ItemTitle>{t("tools")}</ItemTitle><ItemDescription>{t("toolsHint")}</ItemDescription></ItemContent>{chevron}</button></Item></div>}
        {teamEnabled && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" onClick={() => { setOpen(false); openProjectTab("team"); }}>
          <ItemContent><ItemTitle>{t("viewTeam")}</ItemTitle><ItemDescription>{t("viewTeamHint")}</ItemDescription></ItemContent>{chevron}</button></Item></div>}
        <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" data-pin-home="" disabled={pin.busy} onClick={() => { setOpen(false); pin.toggle(); }}>
          <ItemContent><ItemTitle>{pin.label}</ItemTitle></ItemContent></button></Item></div>
        {canArchive && <div role="listitem"><Item size="sm" asChild><button type="button" className="w-full text-start" disabled={busy} onClick={() => { setError(""); if (archived) void setArchived(false); else setStep("archive"); }}>
          <ItemContent><ItemTitle>{archived ? t("restore") : t("archive")}</ItemTitle><ItemDescription>{archived ? t("restoreHint") : t("archiveHint")}</ItemDescription></ItemContent>{chevron}</button></Item></div>}
        <div role="listitem"><Item size="sm" asChild><Link href={backHref}>
          <ItemContent><ItemTitle>{t("backToProjects")}</ItemTitle><ItemDescription>{t("backHint")}</ItemDescription></ItemContent>{chevron}</Link></Item></div>
      </ItemGroup> : step === "archive" ? <div className="space-y-3" data-density="comfortable">
        {problem}
        <p className="text-sm text-muted-foreground" data-archive-consequence="">{consequence}</p>
        <Button type="button" className="h-12 w-full rounded-full" disabled={busy} onClick={() => void setArchived(true)}>{t("archive")}</Button>
        <Button type="button" variant="secondary" className="h-12 w-full rounded-full" disabled={busy} onClick={() => { setError(""); setStep("menu"); }}>{t("cancel")}</Button>
      </div> : step === "tools" ? <div className="space-y-2">
        {problem}
        <div className="divide-y">{pageTools.map((key) => { const held = usedTools.includes(key);
          return <Label key={key} className="flex min-h-11 items-center justify-between gap-3 py-1 text-sm font-normal"><span>{m(key)}{held && <span className="block text-xs text-muted-foreground">{t("toolHasData")}</span>}</span>
            <Switch aria-label={m(key)} checked={held || chosen.includes(key)} disabled={busy || held} onCheckedChange={(on) => setChosen((list) => on ? [...list, key] : list.filter((item) => item !== key))} /></Label>; })}</div>
        <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void send("tools", "PUT", { modules: chosen }, setError)}>{t("toolsSave")}</Button>
      </div> : <div className="space-y-2">
        {problem}
        {/* The chosen status is a soft fill with a check, not the primary action's blue. */}
        {(["draft", "active"] as const).map((value) => <Button key={value} type="button" variant={value === status ? "secondary" : "outline"} className="min-h-11 w-full" disabled={busy} aria-pressed={value === status} onClick={() => void choose(value)}>{value === status && <Check aria-hidden="true" />}{c(`statuses.${value}`)}</Button>)}
      </div>}
    </PhoneSheetContent>
  </PhoneSheet>;
  const editor = <EditProjectSheet tenantId={tenantId} campaignId={campaignId} details={details} ministryZone={ministryZone} note={editingDetails?.note} open={editingDetails !== null} onOpenChange={(next) => { if (!next) setEditingDetails(null); }} />;
  if (desktop) return <>
    <ShellHeaderPortal><div className="ms-auto flex items-center gap-2"><NextStep tenantId={tenantId} actions={next} className="h-9 min-h-9" /><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" aria-label={t("options")} data-project-options=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" data-project-menu="">
        {canReport && <><DropdownMenuItem disabled={busy} data-project-report="" onSelect={() => void report()}><NotebookPen aria-hidden="true" />{t("writeReport")}</DropdownMenuItem><DropdownMenuSeparator /></>}
        {tripAlbumHref && <DropdownMenuItem asChild><Link href={tripAlbumHref} data-project-trip-album=""><Images aria-hidden="true" />{t("tripAlbum")}</Link></DropdownMenuItem>}
        {canChangeStatus && <><DropdownMenuLabel>{t("changeStatus")}</DropdownMenuLabel>
          {(["draft", "active"] as const).map((value) => <DropdownMenuItem key={value} disabled={busy} onSelect={() => void choose(value, fail)}><Check aria-hidden="true" className={value === status ? undefined : "invisible"} />{c(`statuses.${value}`)}</DropdownMenuItem>)}
          <DropdownMenuSeparator /></>}
        {canChangeStatus && <DropdownMenuItem data-project-edit-open="" onSelect={() => editDetails()}><Pencil aria-hidden="true" />{t("editProject")}</DropdownMenuItem>}
        {canChangeTools && <DropdownMenuItem onSelect={editTools}><SlidersHorizontal aria-hidden="true" />{t("tools")}</DropdownMenuItem>}
        {teamEnabled && <DropdownMenuItem onSelect={() => openProjectTab("team")}><UsersRound aria-hidden="true" />{t("viewTeam")}</DropdownMenuItem>}
        <DropdownMenuItem data-pin-home="" disabled={pin.busy} onSelect={() => pin.toggle()}>{pin.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pin.label}</DropdownMenuItem>
        {canArchive && (archived
          ? <DropdownMenuItem disabled={busy} onSelect={() => void setArchived(false, fail)}><ArchiveRestore aria-hidden="true" />{t("restore")}</DropdownMenuItem>
          : <DropdownMenuItem onSelect={() => setConfirming(true)}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>)}
        <DropdownMenuItem asChild><Link href={backHref}><ArrowLeft aria-hidden="true" />{t("backToProjects")}</Link></DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu></div></ShellHeaderPortal>
    {sheet}
    {editor}
    <ConfirmDialog tone="neutral" open={confirming} onOpenChange={setConfirming} title={t("archive")} description={consequence} cancelLabel={t("cancel")} confirmLabel={t("archive")}
      onConfirm={async () => { let failure = ""; await setArchived(true, (message) => { failure = message; }); return failure || undefined; }} />
  </>;
  return <>
    {/* The shared round header button, so the header keeps its height when the button arrives. */}
    <ShellHeaderPortal><div className="ms-auto flex shrink-0"><PhoneRoundButton label={t("options")} data-project-options="" onClick={show}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></div></ShellHeaderPortal>
    {sheet}
    {editor}
    {stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />}
  </>;
}
