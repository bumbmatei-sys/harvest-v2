/** Derived from Shadcn UI Kit item tables19 (premium), registry retrieved 2026-12-17, approved 2026-11-16 (People screen layout). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import type { ContactKind } from "@/lib/contact-kinds";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ChevronDown, Layers, RotateCcw, Save, SlidersHorizontal, Trash2, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ObjectType, ViewState } from "@/lib/crm-fields";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PhoneSheetClose, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { useListState } from "./list-state";
import { useCrmRequest } from "./request";
import { ChipRow } from "@/components/discover/discover-chips";
import { peopleChips, type PeopleTag } from "@/lib/people-chips";

export type ViewSummary = { id: string; name: string; kind: "system" | "workspace" | "personal"; state: ViewState; version: number };

/**
 * The phone list's view chips (prototype, founder 3 Dec 2026): every saved view as a chip, the open one filled; the first built-in view reads "All".
 * Saving, updating and deleting views stay on the desktop view menu.
 */
export function ViewChips({ views, current, className }: { views: ViewSummary[]; current: ViewSummary; className?: string }) {
  const t = useTranslations("Crm");
  const { navigate } = useListState();
  const first = views.find((view) => view.kind === "system");
  return <ChipRow label={t("phoneViews")} labelHidden fadeEnd className={className} chips={views.map((view) => ({
    id: view.id, active: view.id === current.id, onSelect: () => navigate(view.state, { view: view.id }),
    label: view.id === first?.id ? t("phoneAll") : view.kind === "system" ? t(`systemViews.${view.name}`) : view.name,
  }))} />;
}

/**
 * The phone People chips (founder decision, 4 Dec 2026, prototype contacts()): All, the ministry's most used tags and Starred, on the same
 * ChipRow. Each chip replaces the list's conditions with its one filter; All clears them. The saved views move into the More menu
 * (ListViewOptions) and the consent filters stay in the filter popover.
 */
/** The kind chips' labels, only for kinds somebody has. */
const kindLabels = (t: (key: `kindChips.${ContactKind}`) => string, kinds: readonly ContactKind[]) => Object.fromEntries(kinds.map((kind) => [kind, t(`kindChips.${kind}`)])) as Partial<Record<ContactKind, string>>;

export function PeopleChips({ tags, kinds = [], followUps = false, className }: { tags: readonly PeopleTag[]; kinds?: readonly ContactKind[]; followUps?: boolean; className?: string }) {
  const t = useTranslations("Crm");
  const { state, navigate } = useListState();
  return <ChipRow label={t("phoneTags")} labelHidden fadeEnd className={className} chips={peopleChips(tags, state, { all: t("phoneAll"), starred: t("starred"), kinds: kindLabels(t, kinds), ...(followUps ? { followUps: t("followUps") } : {}) }).map((chip) => ({
    id: chip.id, label: chip.label, active: chip.active, icon: chip.kind === "starred" ? Star : undefined, onSelect: () => navigate({ filters: chip.filter ? [chip.filter] : [], sources: [] }, { view: null }),
  }))} />;
}

/**
 * The desktop saved lists as tabs (founder, 17 Dec 2026, People screen layout): All first, then Starred on People, then the ministry's saved lists.
 * Each opens its list; Starred is the People chip preset. The phone keeps the chips (PeopleChips, ViewChips) and the More menu rows.
 */
export function ListTabs({ views, current, modified, peopleTags, peopleKinds = [], className }: { views: ViewSummary[]; current: ViewSummary; modified: boolean; peopleTags?: readonly PeopleTag[]; peopleKinds?: readonly ContactKind[]; className?: string }) {
  const t = useTranslations("Crm");
  const { state, navigate } = useListState();
  const first = views.find((view) => view.kind === "system");
  const presets = peopleTags ? peopleChips(peopleTags, state, { all: t("phoneAll"), starred: t("starred"), kinds: kindLabels(t, peopleKinds) }) : [];
  const starred = presets.find((chip) => chip.kind === "starred"), kinds = presets.filter((chip) => chip.kind === "personKind");
  const label = (view: ViewSummary) => (view.id === first?.id ? t("phoneAll") : view.kind === "system" ? t(`systemViews.${view.name}`) : view.name);
  // An edited saved list keeps its tab; filters or a search added to the default list (no saved list open) leave no tab selected.
  const activeKind = kinds.find((chip) => chip.active);
  const active = starred?.active ? "starred" : activeKind ? activeKind.id : modified && current.id === first?.id ? "" : current.id;
  const tabs = [...(first ? [{ id: first.id, label: label(first), onSelect: () => navigate(first.state, { view: first.id }) }] : []),
    ...(starred ? [{ id: "starred", label: starred.label, onSelect: () => navigate({ filters: starred.filter ? [starred.filter] : [], sources: [] }, { view: null }) }] : []),
    ...kinds.map((chip) => ({ id: chip.id, label: chip.label, onSelect: () => navigate({ filters: chip.filter ? [chip.filter] : [], sources: [] }, { view: null }) })),
    // The ministry's own saved lists; the built-in lists stay in the list menu (they would crowd the row).
    ...views.filter((view) => view.kind !== "system" && view.id !== first?.id).map((view) => ({ id: view.id, label: label(view), onSelect: () => navigate(view.state, { view: view.id }) }))];
  // The kit's segment toggle (tables19): an outline ToggleGroup of joined small items; choosing the open one keeps it chosen.
  return <ToggleGroup type="single" variant="outline" size="sm" spacing={0} value={active} onValueChange={(value) => { if (value) tabs.find((tab) => tab.id === value)?.onSelect(); }}
    aria-label={t("savedLists")} className={cn("hidden min-w-0 max-w-[40%] flex-nowrap overflow-x-auto [scrollbar-width:none] lg:flex xl:max-w-[55%] [&>*]:shrink-0", className)}>
    {tabs.map((tab) => <ToggleGroupItem key={tab.id} value={tab.id}>{tab.label}</ToggleGroupItem>)}
  </ToggleGroup>;
}

/** The saved views as rows in the phone More menu, when the People chips take the chip row (one row per view; the open one is checked). */
/**
 * The phone list's ••• row "Sort & filter" (R4, the founder's navigation reference puts the filter behind •••, not beside the search): it opens the list's own
 * Sort & filter sheet by pressing the filter button, which the unified phone keeps in the page but does not draw.
 */
export function PhoneFilterRow() {
  const t = useTranslations("Crm");
  return <PhoneSheetClose asChild><button type="button" data-phone-filter-row="" className={phoneSheetOption}
    onClick={() => document.querySelector<HTMLElement>("main [data-phone-list-head] [data-list-filter]")?.click()}><SlidersHorizontal aria-hidden="true" />{t("sortAndFilter")}</button></PhoneSheetClose>;
}

/**
 * The phone list's ••• rows for an edited list (R4, the navigation reference has no "Save as new list / Reset" bar on the screen): Update list, Save as new list and
 * Reset, each pressing the matching button the page keeps (ViewMenu), so the dialogs and requests stay in one place. Nothing is drawn when the list is not edited.
 */
export function PhoneViewRows({ modified, writable, ownedEditable }: { modified: boolean; writable: boolean; ownedEditable: boolean }) {
  const t = useTranslations("Crm");
  if (!modified) return null;
  const row = (selector: string, label: string, Icon: typeof Save) => <PhoneSheetClose asChild><button type="button" className={phoneSheetOption}
    onClick={() => document.querySelector<HTMLElement>(`main [data-phone-list-head] ${selector}`)?.click()}><Icon aria-hidden="true" />{label}</button></PhoneSheetClose>;
  return <>
    {ownedEditable && row("[data-view-update]", t("updateView"), Save)}
    {writable && !ownedEditable && row("[data-view-save]", t("saveAsNewView"), Save)}
    {row("[data-view-reset]", t("resetToView"), RotateCcw)}
  </>;
}

export function ListViewOptions({ views, current }: { views: ViewSummary[]; current: ViewSummary }) {
  const t = useTranslations("Crm");
  const { navigate } = useListState();
  const first = views.find((view) => view.kind === "system");
  return <div role="group" aria-label={t("phoneViews")} className="flex flex-col items-stretch gap-0.5 border-b pb-1">
    <p className="px-2 pt-1 text-xs text-muted-foreground">{t("phoneViews")}</p>
    {views.map((view) => <Button key={view.id} type="button" variant="ghost" size="responsive" aria-pressed={view.id === current.id} className="justify-start" onClick={() => navigate(view.state, { view: view.id })}>
      <Check aria-hidden="true" className={view.id === current.id ? undefined : "invisible"} />{view.id === first?.id ? t("phoneAll") : view.kind === "system" ? t(`systemViews.${view.name}`) : view.name}</Button>)}
  </div>;
}

/**
 * Saved views: personal or shared with the workspace. Applying a view writes its state
 * into the URL; Update, Save as, Delete and Reset are always explicit actions.
 */
export function ViewMenu({ tenantId, objectType, views, current, modified, writable }: {
  tenantId: string; objectType: ObjectType; views: ViewSummary[]; current: ViewSummary; modified: boolean; writable: boolean;
}) {
  const t = useTranslations("Crm");
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const { state, navigate } = useListState();
  const [saveOpen, setSaveOpen] = useState(false), [deleteOpen, setDeleteOpen] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const name = (view: ViewSummary) => (view.kind === "system" ? t(`systemViews.${view.name}`) : view.name);
  const endpoint = `/api/workspaces/${tenantId}/crm/views`;
  const ownedEditable = writable && current.kind !== "system";
  async function update() {
    setBusy(true); setError("");
    const result = await crmRequest<ViewSummary>(`${endpoint}/${current.id}?object=${objectType}`, { method: "PATCH", body: { state, version: current.version } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }
  async function saveAs(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const result = await crmRequest<ViewSummary>(`${endpoint}?object=${objectType}`, { method: "POST", body: { objectType, name: String(form.get("name") ?? "").trim(), shared: form.get("visibility") === "workspace", state } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setSaveOpen(false); navigate(result.data.state, { view: result.data.id });
  }
  async function remove() {
    setBusy(true); setError("");
    const result = await crmRequest(`${endpoint}/${current.id}?object=${objectType}`, { method: "DELETE" });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setDeleteOpen(false); navigate({ q: "", sort: "name", filters: [], columns: null, density: "comfortable" }, { view: null });
  }
  const groups = [["system", t("builtInViews")], ["workspace", t("workspaceViews")], ["personal", t("myViews")]] as const;
  // On the phone list the menu itself is hidden (views are chips or More menu rows); the row shows only while a view is edited or an error is shown.
  return <div className={cn("flex min-w-0 flex-wrap items-center gap-1 lg:gap-2", !modified && !(error && !saveOpen && !deleteOpen) && "phone-list:hidden")}>
    <ButtonGroup className="phone-list:hidden">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><Button variant="outline" size="responsive" className="max-w-32 lg:max-w-64"><Layers aria-hidden="true" className="max-lg:hidden" /><span className="truncate lg:sr-only">{name(current)}</span>{modified && <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-xs font-normal">{t("edited")}</Badge>}<ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {groups.map(([kind, heading]) => { const list = views.filter((view) => view.kind === kind); return list.length ? <DropdownMenuGroup key={kind}>
            <DropdownMenuLabel className="text-xs text-muted-foreground">{heading}</DropdownMenuLabel>
            {list.map((view) => <DropdownMenuItem key={view.id} onSelect={() => navigate(view.state, { view: view.id })}>
              <span className="min-w-0 flex-1 truncate">{name(view)}</span>{view.id === current.id && <Check aria-hidden="true" />}
            </DropdownMenuItem>)}
          </DropdownMenuGroup> : null; })}
          {writable && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => { setError(""); setSaveOpen(true); }}><Save aria-hidden="true" />{t("saveAsNewView")}</DropdownMenuItem></>}
          {ownedEditable && <DropdownMenuItem variant="destructive" onSelect={() => { setError(""); setDeleteOpen(true); }}><Trash2 aria-hidden="true" />{t("deleteView")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
    {/* The unified phone keeps these buttons in the page but does not draw them: the ••• sheet has the same actions (PhoneViewRows). */}
    {modified && <div className="flex flex-wrap items-center gap-1 lg:gap-2 [[data-unified-phone]_&]:max-lg:hidden">
      {ownedEditable && <Button size="responsive" variant="outline" disabled={busy} data-view-update="" onClick={() => void update()}><Save aria-hidden="true" />{t("updateView")}</Button>}
      {writable && !ownedEditable && <Button size="responsive" variant="outline" data-view-save="" onClick={() => { setError(""); setSaveOpen(true); }}><Save aria-hidden="true" />{t("saveAsNewView")}</Button>}
      <Button size="responsive" variant="ghost" className="text-muted-foreground" data-view-reset="" onClick={() => navigate(current.state, { view: current.id })}><RotateCcw aria-hidden="true" />{t("resetToView")}</Button>
    </div>}
    {error && !saveOpen && !deleteOpen && <p role="alert" className="basis-full text-xs text-destructive">{error}</p>}
    <Dialog open={saveOpen} onOpenChange={(value) => { if (!busy) setSaveOpen(value); }}>
      <DialogContent className="rounded-xl sm:max-w-[420px]">
        <DialogHeader><DialogTitle>{t("saveAsNewView")}</DialogTitle><DialogDescription>{t("saveViewDescription")}</DialogDescription></DialogHeader>
        <form onSubmit={saveAs} className="space-y-4">
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <Field className="gap-2"><FieldLabel htmlFor="view-name">{t("viewName")}</FieldLabel><Input id="view-name" name="name" required maxLength={60} defaultValue={current.kind === "system" ? "" : current.name} autoFocus /></Field>
          <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("whoCanSeeIt")}</legend>
            <RadioGroup name="visibility" defaultValue="personal" className="gap-2">
              <Label className="flex items-start gap-2 font-normal"><RadioGroupItem value="personal" className="mt-0.5" /><span><span className="block text-sm">{t("onlyMe")}</span><span className="block text-xs text-muted-foreground">{t("onlyMeHelp")}</span></span></Label>
              <Label className="flex items-start gap-2 font-normal"><RadioGroupItem value="workspace" className="mt-0.5" /><span><span className="block text-sm">{t("everyoneInWorkspace")}</span><span className="block text-xs text-muted-foreground">{t("everyoneInWorkspaceHelp")}</span></span></Label>
            </RadioGroup></fieldset>
          <DialogFooter><DialogClose asChild><Button type="button" variant="ghost" disabled={busy}>{t("cancel")}</Button></DialogClose><Button disabled={busy}>{busy ? t("saving") : t("saveView")}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <AlertDialog open={deleteOpen} onOpenChange={(value) => { if (!busy) setDeleteOpen(value); }}>
      <AlertDialogContent className="rounded-xl bg-card"><AlertDialogHeader><AlertDialogTitle>{t("deleteViewTitle", { name: name(current) })}</AlertDialogTitle><AlertDialogDescription>{current.kind === "workspace" ? t("deleteSharedViewHelp") : t("deleteViewHelp")}</AlertDialogDescription></AlertDialogHeader>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={busy} onClick={(event) => { event.preventDefault(); void remove(); }}>{t("deleteView")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
