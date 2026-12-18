/** Derived from Shadcn UI Kit item onboarding-screen6 (premium), registry retrieved 2026-12-11 (@shadcnuikit/onboarding-screen6, read from the registry JSON with the environment token), approved 2026-12-11 (Harvest Mobile M19): the "Personalize dashboard" trigger button and the personalize panel that chooses what belongs on the page. Rows are list-block2 (premium, approved 2026-12-05) with list-block3 switches (premium, approved 2026-11-27), as in settings-list.tsx; the full-screen frame is the shared right Sheet with PhoneDetailHeader (button-group15, approved 2026-12-01). Local changes: docs/ui-sources.md. */
"use client";
import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { phoneCreateKinds } from "@/lib/navigation";
import { homeBlockIcons, homeBlockOrder, maxQuickActions, moveItem, type HomeBlockId, type HomeLayout, type QuickActionId } from "@/lib/home-layout";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";

type Named<T extends string> = { id: T; label: string };
const kindIcons = new Map<string, LucideIcon>(phoneCreateKinds.map((kind) => [kind.id, kind.icon]));

/**
 * Edit Home (Harvest Mobile M19; Eden 31's "Edit Home" row at the end of the Home): a full-screen phone view where the person reorders and hides
 * the Home blocks they can see and chooses their quick-action tiles (one to eight, from their own + menu). Save stores the layout for this person
 * in this ministry; Reset to default removes it. Desktop never shows the trigger.
 */
export function EditHome({ tenantId, layout, blocks, actions, chosen, icon }: {
  tenantId: string; layout: HomeLayout; /** The unified phone: the trigger is an icon button beside the greeting. */ icon?: boolean;
  /** The blocks this person can see, in their current order. */
  blocks: readonly Named<HomeBlockId>[];
  /** Every quick action this person can create, in + menu order. */
  actions: readonly Named<QuickActionId>[];
  /** The tiles shown now (saved choice or defaults). */
  chosen: readonly QuickActionId[];
}) {
  const t = useTranslations("MinistryHome.edit");
  const router = useRouter();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [order, setOrder] = useState<HomeBlockId[]>([]), [hidden, setHidden] = useState<HomeBlockId[]>([]), [quick, setQuick] = useState<QuickActionId[]>([]);
  const labels = useMemo(() => new Map<string, string>([...blocks, ...actions].map((item) => [item.id, item.label])), [blocks, actions]);
  function start(value: boolean) {
    if (value) { setOrder(blocks.map((block) => block.id)); setHidden(layout.hidden.filter((id) => blocks.some((block) => block.id === id))); setQuick([...chosen]); setError(""); }
    setOpen(value);
  }
  async function send(method: "PUT" | "DELETE") {
    setBusy(true); setError("");
    try {
      // Blocks this person cannot see keep their saved place after the visible ones, and stay hidden if they were.
      const rest = homeBlockOrder(layout).filter((id) => !order.includes(id));
      const body = method === "PUT" ? JSON.stringify({ order: [...order, ...rest], hidden: [...hidden, ...layout.hidden.filter((id) => rest.includes(id))], quick }) : undefined;
      const response = await fetch(`/api/workspaces/${tenantId}/home-layout`, { method, body, headers: body ? { "content-type": "application/json" } : undefined });
      if (!response.ok) { setError(t("couldNotSave")); return; }
      setOpen(false);
      router.refresh();
    } catch { setError(t("couldNotSave")); }
    finally { setBusy(false); }
  }
  const unchosen = actions.filter((action) => !quick.includes(action.id));
  return <Sheet open={open} onOpenChange={start}>
    <SheetTrigger asChild>
      {/* onboarding-screen6's "Personalize dashboard" trigger: a button with a leading icon; ghost and centred like Eden's last Home row. */}
      {icon ? <Button type="button" variant="ghost" size="icon" className="text-muted-foreground size-11 shrink-0" aria-label={t("open")} data-testid="edit-home-open"><SlidersHorizontal aria-hidden="true" /></Button>
        : <Button type="button" variant="ghost" className="mx-auto min-h-11 text-muted-foreground" data-testid="edit-home-open"><SlidersHorizontal aria-hidden="true" />{t("open")}</Button>}
    </SheetTrigger>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} className="w-full gap-0 overflow-y-auto pt-0 sm:max-w-md" data-testid="edit-home">
      <SheetTitle className="sr-only">{t("title")}</SheetTitle>
      <PhoneDetailHeader title={t("title")} backLabel={t("back")} onBack={() => start(false)} testId="edit-home-header"
        action={<Button type="button" size="sm" className="min-h-11 rounded-full px-4" disabled={busy} onClick={() => void send("PUT")} data-testid="edit-home-save">{t("save")}</Button>} />
      <div className="flex flex-col gap-5 px-4 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <Group label={t("blocks")} testId="edit-home-blocks">
          {order.map((id, index) => <Row key={id} id={id} label={labels.get(id) ?? id} icon={homeBlockIcons[id]} index={index} count={order.length}
            onMove={(by) => setOrder(moveItem(order, index, by))} checked={!hidden.includes(id)}
            onCheckedChange={(on) => setHidden(on ? hidden.filter((item) => item !== id) : [...hidden, id])} />)}
        </Group>
        {actions.length > 0 && <Group label={t("quick")} count={t("count", { count: quick.length, max: maxQuickActions })} testId="edit-home-quick">
          {quick.map((id, index) => <Row key={id} id={id} label={labels.get(id) ?? id} icon={kindIcons.get(id)} index={index} count={quick.length}
            onMove={(by) => setQuick(moveItem(quick, index, by))} checked disabled={quick.length === 1}
            onCheckedChange={() => setQuick(quick.filter((item) => item !== id))} />)}
          {unchosen.map((action) => <Row key={action.id} id={action.id} label={action.label} icon={kindIcons.get(action.id)} checked={false}
            disabled={quick.length >= maxQuickActions} onCheckedChange={() => setQuick([...quick, action.id])} />)}
        </Group>}
        <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => void send("DELETE")} data-testid="edit-home-reset">
          <RotateCcw aria-hidden="true" />{t("reset")}
        </Button>
      </div>
    </SheetContent>
  </Sheet>;
}

/** list-block2's muted heading over a card of divided rows (settings-list.tsx), with an optional muted count at the right of the heading. */
function Group({ label, count, testId, children }: { label: string; count?: string; testId: string; children: React.ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="flex flex-col gap-2" data-testid={testId}>
    <div className="flex items-center justify-between gap-2 px-1">
      <h3 id={id} className="text-xs font-medium text-muted-foreground">{label}</h3>
      {count && <span className="text-xs text-muted-foreground tabular-nums">{count}</span>}
    </div>
    <Card className="gap-0 overflow-hidden py-0"><ItemGroup aria-labelledby={id} className="gap-0 has-data-[size=sm]:gap-0">{children}</ItemGroup></Card>
  </section>;
}

/** A list-block2 row (icon tile, label) with up and down buttons (44px) and a list-block3 switch that shows or hides the entry. */
function Row({ id, label, icon: Icon, index, count, onMove, checked, disabled, onCheckedChange }: {
  id: string; label: string; icon?: LucideIcon; index?: number; count?: number; onMove?: (by: -1 | 1) => void;
  checked: boolean; disabled?: boolean; onCheckedChange: (checked: boolean) => void;
}) {
  const t = useTranslations("MinistryHome.edit");
  const switchId = useId();
  const arrow = "size-11 shrink-0 text-muted-foreground";
  return <Item role="listitem" size="sm" variant="outline" className="min-h-14 w-full gap-1 rounded-none border-x-0 border-t-0 py-1 pr-2 pl-4 last:border-b-0" data-edit-row={id}>
    <ItemMedia className="size-8 rounded-md border bg-muted text-muted-foreground">{Icon && <Icon className="size-4" aria-hidden="true" />}</ItemMedia>
    <ItemContent className="min-w-0 pl-2"><ItemTitle className="max-w-full truncate"><label htmlFor={switchId}>{label}</label></ItemTitle></ItemContent>
    <ItemActions className="gap-0">
      {onMove && index !== undefined && count !== undefined ? <>
        <Button type="button" variant="ghost" size="icon" className={arrow} disabled={index === 0} aria-label={t("moveUp", { name: label })} onClick={() => onMove(-1)}><ChevronUp aria-hidden="true" /></Button>
        <Button type="button" variant="ghost" size="icon" className={arrow} disabled={index === count - 1} aria-label={t("moveDown", { name: label })} onClick={() => onMove(1)}><ChevronDown aria-hidden="true" /></Button>
      </> : <span aria-hidden="true" className="w-22 shrink-0" />}
      <span className="flex min-h-11 min-w-11 items-center justify-center"><Switch id={switchId} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} /></span>
    </ItemActions>
  </Item>;
}
