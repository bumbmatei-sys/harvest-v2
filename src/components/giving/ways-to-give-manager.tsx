/** Derived from Shadcn UI Kit item list-block29 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { cn } from "@/lib/utils";
import { useFirstPaint } from "@/hooks/use-first-paint";
import { useMemo, useState } from "react";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Plus, Search, ShieldAlert, Trash2 } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { ChipRow } from "@/components/discover/discover-chips";
import { ListSearch } from "@/components/list-search";
import { ToolViewChips } from "@/components/phone-nav/tool-view-chips";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FormSection } from "@/components/form-section";
import { WaysToGive } from "@/components/giving/ways-to-give";
import { GivingMark } from "@/components/giving/giving-logos";
import { MethodDialog, fromMethod, toInput } from "@/components/giving/ways-to-give-method-dialog";
import { useRequest } from "@/hooks/use-request";
import { givingLimits } from "@/lib/ways-to-give";
import { tapArea } from "@/lib/tap-area";
import type { GivingMethod, GivingStanding } from "@/server/ways-to-give";

const summary = (m: GivingMethod) => m.iban ? `${m.iban.slice(0, 4)} •••• ${m.iban.slice(-4)}` : m.handle ?? (m.url ? new URL(m.url).hostname : "");

/**
 * Operations > Giving > Ways to give: the ministry's own giving accounts, in order, with a live preview of what visitors see. Owners and admins. On a
 * phone (Harvest Mobile M4c) the shared PhoneListHead orders the search with the round add button, the All, Shown and Hidden pills and the count; the
 * rows keep their switch and More menu in the card.
 */
export function WaysToGiveManager({ tenantId, ministryName, initial, standing }: { tenantId: string; ministryName: string; initial: GivingMethod[]; standing: GivingStanding }) {
  const t = useTranslations("WaysToGive");
  const request = useRequest();
  const endpoint = `/api/workspaces/${tenantId}/giving/methods`;
  const [methods, setMethods] = useState(initial);
  const [editing, setEditing] = useState<GivingMethod | "new" | null>(null);
  const [removing, setRemoving] = useState<GivingMethod | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const enabled = useMemo(() => methods.filter((m) => m.enabled), [methods]);
  const liveCount = enabled.length;
  const full = methods.length >= givingLimits.methods;
  const [query, setQuery] = useState(""), [show, setShow] = useState<"all" | "shown" | "hidden">("all"), [recent, setRecent] = useState(false), menu = useUnifiedMenu(), firstPaint = useFirstPaint();
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const listed = methods.filter((m) => (show === "all" || m.enabled === (show === "shown"))
      && (!needle || [m.label, t(`kinds.${m.kind}`), summary(m)].some((text) => text.toLowerCase().includes(needle))));
    return recent ? listed.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)) : listed;
  }, [methods, query, show, t, recent]);

  async function toggle(method: GivingMethod, value: boolean) {
    setError(""); setBusy(true);
    const result = await request<GivingMethod>(`${endpoint}/${method.id}`, { method: "PATCH", body: { version: method.version, method: { ...toInput(fromMethod(method)), enabled: value } } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setMethods((current) => current.map((m) => m.id === method.id ? result.data : m));
  }
  async function move(index: number, by: number) {
    const next = [...methods], [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    setError(""); setBusy(true);
    const result = await request<GivingMethod[]>(`${endpoint}/order`, { method: "PUT", body: { ids: next.map((m) => m.id) } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setMethods(result.data);
  }
  async function remove(method: GivingMethod) {
    const result = await request<{ id: string }>(`${endpoint}/${method.id}`, { method: "DELETE" });
    if (!result.ok) return result.error;
    setMethods((current) => current.filter((m) => m.id !== method.id));
  }

  const add = (
    <Button size="sm" variant="outline" className="max-lg:min-h-11" disabled={full} onClick={() => setEditing("new")}>
      <Plus />
      {t("add")}
    </Button>
  );

  return <PhoneListHead className="space-y-4" data-ways-to-give-manager="">
    <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
      <div {...phoneListSlot("lead")}>
        <InputGroup className="w-full min-h-11"><InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("search")} aria-label={t("search")} /></InputGroup>
      </div>
      <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
        <PhoneMoreSheet title={t("title")} actions={(["shown", "hidden"] as const).map((value) => ({ id: value, label: t(`chips.${value}`), checked: show === value, onSelect: () => setShow(show === value ? "all" : value) }))} />
        <PhoneRoundButton label={t("add")} data-list-add disabled={full} onClick={() => setEditing("new")}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></div>
      <div {...phoneListSlot("chips")} className={firstPaint}><ChipRow label={t("showFilter")} labelHidden className="mx-0 px-0" chips={menu ? [
        { id: "all", label: t("chips.all"), active: show === "all" && !recent, onSelect: () => { setShow("all"); setRecent(false); } },
        { id: "recent", label: t("chipRecent"), active: recent, onSelect: () => setRecent(true) },
        ...(show === "all" ? [] : [{ id: show, label: t(`chips.${show}`), active: true, removable: true, onSelect: () => setShow("all") }]),
      ] : (["all", "shown", "hidden"] as const).map((value) => ({ id: value, label: t(`chips.${value}`), active: show === value, onSelect: () => setShow(value) }))} /></div>
      <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: methods.length, live: liveCount })}</span></p>
      {full && <p data-giving-limit className="text-muted-foreground text-xs">{t("limit", { max: givingLimits.methods })}</p>}
    </div>
    {standing.hidden && <Alert variant="destructive" data-giving-hidden><ShieldAlert aria-hidden="true" /><AlertTitle>{t("hiddenByStaff")}</AlertTitle>
      <AlertDescription>{standing.reason ? t("hiddenReason", { reason: standing.reason }) : t("hiddenNoReason")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className={cn("grid gap-6", methods.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]")}>
    <Card className="w-full self-start phone-list:gap-0 phone-list:py-0 lg:gap-4 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:py-0 lg:shadow-none lg:ring-0">
      <CardHeader className="phone-list:p-0 lg:px-0">
        <CardTitle><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1></CardTitle>
        <CardDescription className="text-xs phone-list:hidden">
          {methods.length ? t("liveCount", { live: liveCount, total: methods.length }) : t("description")}
          {full && <> {t("limit", { max: givingLimits.methods })}</>}
        </CardDescription>
        <CardAction className="phone-list:hidden">
          {add}
        </CardAction>
      </CardHeader>
      <CardContent className="lg:px-0">
        {/* Desktop: the phone's search and All / Recent. */}
        {methods.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-3 phone-list:hidden">
          <ToolViewChips view={recent ? "recent" : "all"} onView={(next) => setRecent(next === "recent")} label={t("showFilter")} />
          <ListSearch className="ms-auto w-full sm:w-64" value={query} onChange={setQuery} label={t("search")} placeholder={t("search")} />
        </div>}
        {methods.length > 0 && shown.length === 0 ? <div className="py-4"><EmptyState icon={Search} title={t("noMatches")} size="compact" headingLevel={2}
          action={<Button variant="outline" className="min-h-11 lg:min-h-9" onClick={() => { setQuery(""); setShow("all"); }}>{t("resetFilters")}</Button>} /></div>
        : methods.length === 0 ? <EmptyState illustration="emptyGiving" title={t("emptyTitle")} description={t("emptyDescription")} size="compact" headingLevel={2} action={<div className="lg:hidden">{add}</div>} /> : (
        <ItemGroup className="gap-0 has-data-[size=sm]:gap-0 lg:rounded-xl lg:border lg:bg-card lg:px-3" aria-label={t("title")} data-giving-list>
          {shown.map((method) => {
            const index = methods.indexOf(method);
            return (
              <Item
                key={method.id}
                role="listitem"
                size="sm"
                variant="outline"
                className="rounded-none border-x-0 border-t-0 px-0 last:border-b-0"
                data-giving-row={method.id}
              >
                <ItemMedia className="bg-muted size-8 self-start rounded-md border">
                  <GivingMark kind={method.kind} label={t(`kinds.${method.kind}`)} className="size-4" />
                </ItemMedia>
                <ItemContent className="min-w-0 gap-1">
                  <ItemTitle className="flex-wrap break-words">
                    {method.label}
                    {!method.enabled && (
                      <Badge variant="outline">
                        <span className="bg-muted-foreground size-1.5 rounded-full" />
                        {t("hidden")}
                      </Badge>
                    )}
                  </ItemTitle>
                  <ItemDescription className="flex items-center gap-3 text-xs">
                    <span className="break-all">{t(`kinds.${method.kind}`)}</span>
                    <span className="text-foreground break-all tabular-nums">
                      {summary(method)}
                    </span>
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <label className="flex size-11 items-center justify-center lg:size-auto">
                  <Switch
                    className={tapArea.switch}
                    checked={method.enabled}
                    disabled={busy}
                    aria-label={t("showLabel", { label: method.label })}
                    onCheckedChange={(checked) => void toggle(method, checked)}
                  />
                  </label>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="max-lg:size-11"
                        aria-label={t("actionsFor", { label: method.label })}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setEditing(method)}><Pencil />{t("editItem")}</DropdownMenuItem>
                      <DropdownMenuItem className="max-lg:min-h-11" disabled={busy || index === 0} onSelect={() => void move(index, -1)}><ArrowUp />{t("moveUpItem")}</DropdownMenuItem>
                      <DropdownMenuItem className="max-lg:min-h-11" disabled={busy || index === methods.length - 1} onSelect={() => void move(index, 1)}><ArrowDown />{t("moveDownItem")}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" className="max-lg:min-h-11" onSelect={() => setRemoving(method)}>
                        <Trash2 />
                        {t("removeItem")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </ItemActions>
              </Item>
            );
          })}
        </ItemGroup>
        )}
      </CardContent>
    </Card>
    {methods.length > 0 && <FormSection title={t("preview")}>
      {enabled.length && !standing.hidden ? <WaysToGive methods={enabled} ministryName={ministryName} inert headingLevel={3} />
        : <EmptyState size="compact" title={t("previewEmpty")} />}
    </FormSection>}
    </div>
    {editing && <MethodDialog key={editing === "new" ? "new" : editing.id} endpoint={endpoint} method={editing === "new" ? null : editing}
      onClose={() => setEditing(null)} onSaved={(saved) => { setMethods((list) => list.some((m) => m.id === saved.id) ? list.map((m) => m.id === saved.id ? saved : m) : [...list, saved]); setEditing(null); }} />}
    <ConfirmDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }} title={t("removeTitle")} description={removing ? t("removeBody", { label: removing.label }) : undefined}
      cancelLabel={t("cancel")} confirmLabel={t("removeConfirm")} onConfirm={async () => { if (removing) { const problem = await remove(removing); if (problem) return problem; setRemoving(null); } }} />
  </PhoneListHead>;
}
