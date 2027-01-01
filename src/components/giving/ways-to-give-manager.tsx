/** Derived from Shadcn UI Kit item list-block29 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, ChevronRight, GripVertical, HandHeart, Plus, ShieldAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { PreviewCard } from "@/components/builder/preview-card";
import { PageCover, PageHeader } from "@/components/link-in-bio/page-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { GivingTile } from "@/components/giving/giving-logos";
import { AddWayPanel } from "@/components/giving/ways-to-give-add";
import { WaysToGive } from "@/components/giving/ways-to-give";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { useRequest } from "@/hooks/use-request";
import { formatIban, givingLimits, shortGivingUrl } from "@/lib/ways-to-give";
import { tapArea } from "@/lib/tap-area";
import { cn } from "@/lib/utils";
import { isLegacyTabId, type BioView } from "@/lib/link-in-bio";
import type { GivingMethod, GivingStanding } from "@/server/ways-to-give";
import { useServerRows } from "@/hooks/use-server-rows";

const detail = (m: GivingMethod) => m.iban ? `${formatIban(m.iban).slice(0, 4)} •••• ${m.iban.slice(-4)}` : m.handle ?? (m.url ? shortGivingUrl(m.url) : "");

/** What the computer's preview shows above the Give card: the ministry as its public page draws it. */
export type GivingPreviewPage = { view: BioView; handle: string; photoFileId: string | null; coverFileId: string | null; follows: boolean; /** What Settings holds, shown where the page has no picture of its own. */ logo: string | null; cover: string | null };

function Row({ method, busy, onOpen, onToggle }: { method: GivingMethod; busy: boolean; onOpen: () => void; onToggle: (value: boolean) => void }) {
  const t = useTranslations("WaysToGive");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: method.id, disabled: busy });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-giving-row={method.id}
    className={cn("flex min-h-[66px] items-center gap-1 bg-card pe-4", isDragging && "relative z-10 shadow-lg")}>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("drag", { label: method.label })}
      className="flex size-11 shrink-0 touch-none items-center justify-center text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
    <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-giving-edit="">
      <GivingTile kind={method.kind} />
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{t(`kinds.${method.kind}`)}</span><span className="block truncate text-[13px] text-muted-foreground">{detail(method)}</span></span>
    </button>
    <label className="ms-2 flex h-11 min-w-12 shrink-0 items-center justify-end">
      <Switch className={tapArea.switch} checked={method.enabled} disabled={busy} aria-label={t("showLabel", { label: method.label })} onCheckedChange={onToggle} />
    </label>
  </li>;
}

/**
 * Manage > Giving > Ways to give (founder drawings, 24 Dec 2026): the ministry's own giving accounts in order, each with a switch; tap a row to change or
 * remove it, drag to reorder. On a computer the public page's Give card stands beside the list. Owners and admins.
 */
export function WaysToGiveManager({ tenantId, ministryName, initial, standing, page }: { tenantId: string; ministryName: string; initial: GivingMethod[]; standing: GivingStanding; page: GivingPreviewPage }) {
  const t = useTranslations("WaysToGive");
  const request = useRequest(), router = useRouter();
  const endpoint = `/api/workspaces/${tenantId}/giving/methods`;
  const [methods, setMethods] = useServerRows(initial);
  const [editing, setEditing] = useState<GivingMethod | "new" | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const enabled = methods.filter((m) => m.enabled);
  const tabs = useTranslations("LinkInBio.tabs"), pub = useTranslations("LinkInBio.public");
  // The page's own pictures as its owner sees them, also before it is published.
  const bio = `/api/workspaces/${tenantId}/link-in-bio`;
  const photo = useEventCoverUrl(`${bio}/photo`, page.photoFileId), banner = useEventCoverUrl(`${bio}/banner`, page.coverFileId);
  const photoSrc = page.photoFileId ? photo.url : page.view.hasPhoto ? `/@${encodeURIComponent(page.handle)}/photo` : page.logo;
  const coverSrc = page.coverFileId ? banner.url : page.view.hasCover ? `/@${encodeURIComponent(page.handle)}/banner` : page.cover;
  // The tab that carries the Give block, by name; none where the page has one column or no such block.
  const tab = page.view.tabs.find((x) => x.blocks.some((block) => block.type === "giving"));
  const where = tab ? tab.label || (isLegacyTabId(tab.id) ? tabs(tab.id) : "") : "";
  const full = methods.length >= givingLimits.methods;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  async function toggle(method: GivingMethod, value: boolean) {
    setError(""); setBusy(true);
    const result = await request<GivingMethod>(`${endpoint}/${method.id}`, { method: "PATCH", body: { version: method.version, method: { kind: method.kind, label: method.label, url: method.url, handle: method.handle, iban: method.iban, bic: method.bic, accountHolder: method.accountHolder, note: method.note, enabled: value } } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setMethods((current) => current.map((m) => m.id === method.id ? result.data : m));
  }
  async function reorder({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const before = methods, next = arrayMove(methods, methods.findIndex((m) => m.id === active.id), methods.findIndex((m) => m.id === over.id));
    setError(""); setBusy(true); setMethods(next);
    const result = await request<GivingMethod[]>(`${endpoint}/order`, { method: "PUT", body: { ids: next.map((m) => m.id) } });
    setBusy(false);
    if (!result.ok) { setMethods(before); setError(result.error); return; }
    setMethods(result.data);
  }

  const add = () => setEditing("new");
  const addButton = (className: string) => <Button type="button" disabled={full} onClick={add} data-giving-add-button="" data-accent-action="" data-round="" className={cn("h-[52px]! rounded-full text-base font-semibold", className)}><Plus aria-hidden="true" />{t("add")}</Button>;

  return <div className="space-y-4" data-ways-to-give-manager="">
    <ShellHeaderPortal><PhoneRoundButton label={t("add")} disabled={full} onClick={() => setEditing("new")} className="ms-auto lg:hidden" data-list-add=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></ShellHeaderPortal>
    <div className="hidden items-center gap-3 lg:flex">
      <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full bg-card shadow-soft" aria-label={t("back")} onClick={() => router.push(`/workspaces/${tenantId}/giving/gifts`)}><ArrowLeft aria-hidden="true" /></Button>
      <h1 className="min-w-0 flex-1 text-page-title font-semibold tracking-tight">{t("title")}</h1>
      {methods.length > 0 && addButton("h-11! px-5 text-[15px]")}
    </div>
    <h1 className="sr-only lg:hidden">{t("title")}</h1>
    {standing.hidden && <Alert variant="destructive" data-giving-hidden><ShieldAlert aria-hidden="true" /><AlertTitle>{t("hiddenByStaff")}</AlertTitle>
      <AlertDescription>{standing.reason ? t("hiddenReason", { reason: standing.reason }) : t("hiddenNoReason")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className={cn("grid items-start gap-9", "lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]")}>
      <div className="min-w-0 space-y-3.5">
        {methods.length === 0 ? <div className="px-6 py-16 text-center" data-giving-empty="">
          <div className="mb-6 flex justify-center">{(["wise", "cash_app", "venmo"] as const).map((kind, index) => <GivingTile key={kind} kind={kind} size="lg" className={cn("-mx-1 shadow-soft", index === 0 && "translate-y-1 -rotate-9", index === 1 && "relative z-10", index === 2 && "translate-y-1 rotate-9")} />)}</div>
          <h2 className="text-xl font-semibold tracking-tight">{t("emptyTitle")}</h2>
          <p className="mt-1 mb-6 text-muted-foreground">{t("emptyDescription")}</p>
          {addButton("w-full max-w-xs")}
        </div> : <>
          <Card className="gap-0 overflow-hidden rounded-[20px] py-0 shadow-soft">
            <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={(event) => void reorder(event)}>
              <SortableContext items={methods.map((m) => m.id)} strategy={verticalListSortingStrategy}>
                <ul aria-label={t("title")} className="[&>li+li]:relative [&>li+li]:before:absolute [&>li+li]:before:inset-x-3.5 [&>li+li]:before:top-0 [&>li+li]:before:border-t [&>li+li]:before:border-border [&>li+li]:before:content-['']" data-giving-list="">
                  {methods.map((method) => <Row key={method.id} method={method} busy={busy} onOpen={() => setEditing(method)} onToggle={(value) => void toggle(method, value)} />)}
                </ul>
              </SortableContext>
            </DndContext>
          </Card>
          <button type="button" disabled={full} onClick={add} data-giving-add-button="" className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-card font-semibold shadow-soft outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 lg:hidden"><Plus aria-hidden="true" className="size-[19px]" />{t("add")}</button>
          {full && <p data-giving-limit="" className="text-sm text-muted-foreground">{t("limit", { max: givingLimits.methods })}</p>}
          <h2 className="px-1 pt-2 text-sm font-medium text-muted-foreground">{t("whereItShows")}</h2>
          <Card className="gap-0 rounded-[20px] py-0 shadow-soft">
            <Link href={`/workspaces/${tenantId}/link-in-bio`} className="flex min-h-[66px] items-center gap-3 rounded-[20px] px-3.5 py-2.5 outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50" data-giving-where="">
              <GivingTile icon={HandHeart} className="bg-selected text-primary" />
              <span className="min-w-0 flex-1"><span className="block font-semibold">{t("yourPage")}</span><span className="block truncate text-[13px] text-muted-foreground">{where ? t("tab", { name: where }) : t("giveBlock")}</span></span>
              <ChevronRight aria-hidden="true" className="size-[18px] text-muted-foreground" />
            </Link>
          </Card>
        </>}
      </div>
      <PreviewCard className="hidden max-w-[400px] lg:block" cover={<PageCover cover={coverSrc} seed={page.handle} name={page.view.name} />} data-giving-preview="">
        <PageHeader view={page.view} photo={photoSrc} preview Title="h2">
          {enabled.length > 0 && !standing.hidden && <Button type="button" tabIndex={-1} data-accent-action="" className="h-12 rounded-full text-base font-semibold">{pub("give")}</Button>}
          {page.follows ? <Button type="button" variant="outline" tabIndex={-1} className="h-12 rounded-full border-0 bg-card text-base shadow-soft">{pub("follow")}</Button> : null}
        </PageHeader>
        <div className="pb-4">{enabled.length > 0 && !standing.hidden && <WaysToGive methods={enabled} ministryName={ministryName} inert headingLevel={3} />}</div>
      </PreviewCard>
    </div>
    {editing && <AddWayPanel key={editing === "new" ? "new" : editing.id} endpoint={endpoint} method={editing === "new" ? null : editing} onClose={() => setEditing(null)}
      onSaved={(saved) => { setMethods((list) => list.some((m) => m.id === saved.id) ? list.map((m) => m.id === saved.id ? saved : m) : [...list, saved]); setEditing(null); }}
      onRemoved={(id) => { setMethods((list) => list.filter((m) => m.id !== id)); setEditing(null); }} />}
  </div>;
}
