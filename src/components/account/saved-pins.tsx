/** Reuse only: PhoneListHead (layout only), shadcn InputGroup search, ChipRow (product-list5), AppTile, EmptyState (empty-state15), Alert and Button. Layout source: docs/design/reference/navigation/missing-screens-reference.html (Personal -> Saved). Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bookmark, HandHeart, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { personalItemHref } from "@/lib/personal-home";

export type SavedPinType = "note" | "prayer" | "reminder";
export type SavedPin = {
  id: string;
  itemType: SavedPinType;
  itemId: string;
  title: string;
  /** The start of a note or prayer, for the sheet. */
  text?: string;
  createdAt: string;
  dueOn?: string | null;
};

type Filter = "all" | SavedPinType;

const targetHref: Record<SavedPinType, string> = {
  note: "/account/notes",
  prayer: "/account/prayer",
  reminder: "/account/calendar",
};

function pinTile(itemType: SavedPinType) {
  if (itemType === "prayer") return { icon: HandHeart, tone: "violet" as const };
  if (itemType === "reminder") return phoneAppPresentation("calendar");
  return phoneAppPresentation("notes");
}

/**
 * The signed-in person's private pinned items (`note`, `prayer`, `reminder`) from `/api/account/pins`.
 * Supports type filter chips, client search, links to each item's real screen, and optimistic unpin with rollback and a destructive alert on failure.
 */
export function SavedPins({
  initial,
  onCountChange,
}: {
  initial: readonly SavedPin[];
  onCountChange?: (count: number) => void;
}) {
  const t = useTranslations("AccountScreens.saved.pins");
  const [pins, setPins] = useState<SavedPin[]>(() => [...initial]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());

  const chips = (["all", "note", "prayer", "reminder"] as const).map((id) => ({
    id,
    label: t(id),
    active: filter === id,
    onSelect: () => setFilter(id),
  }));

  const shown = useMemo(() => {
    const wanted = query.trim().toLocaleLowerCase();
    return pins.filter((pin) => {
      if (filter !== "all" && pin.itemType !== filter) return false;
      if (!wanted) return true;
      const label = pin.title || t("untitled");
      return `${label} ${t(`typeLabel.${pin.itemType}`)}`.toLocaleLowerCase().includes(wanted);
    });
  }, [pins, filter, query, t]);

  useEffect(() => { onCountChange?.(pins.length); }, [pins.length, onCountChange]);

  async function unpin(pin: SavedPin) {
    if (pending.has(pin.id)) return;
    const at = pins.findIndex((entry) => entry.id === pin.id);
    setError(null);
    setPending((current) => new Set(current).add(pin.id));
    setPins((current) => current.filter((entry) => entry.id !== pin.id));
    try {
      const response = await fetch("/api/account/pins", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ itemType: pin.itemType, itemId: pin.itemId }),
      });
      if (!response.ok) throw new Error("UNPIN");
    } catch {
      // Only the failed pin goes back: another one removed meanwhile stays removed.
      setPins((current) => current.some((entry) => entry.id === pin.id) ? current : [...current.slice(0, at), pin, ...current.slice(at)]);
      setError(t("unpinFailed"));
    } finally {
      setPending((current) => {
        const updated = new Set(current);
        updated.delete(pin.id);
        return updated;
      });
    }
  }

  if (pins.length === 0 && !error) return null;

  return (
    <section aria-labelledby="saved-pins-heading" className="min-w-0 space-y-3" data-saved-pins="">
      <h2 id="saved-pins-heading" className="px-1 text-xs font-medium text-muted-foreground">
        {t("heading")}
      </h2>
      {error && (
        <Alert variant="destructive" role="alert" data-pins-error="">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {pins.length > 0 && (
        <>
          <PhoneListHead className="flex min-w-0 flex-col gap-2.5">
            <div {...phoneListSlot("lead")} className="min-w-0">
              <InputGroup className="min-h-11 w-full rounded-[12px] border-0 bg-[var(--hv-search-fill,var(--muted))]">
                <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput
                  type="search"
                  className="h-11 text-sm"
                  aria-label={t("searchLabel")}
                  placeholder={t("searchPlaceholder")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </InputGroup>
            </div>
            <div {...phoneListSlot("chips")} className="min-w-0">
              <ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" />
            </div>
          </PhoneListHead>
          {shown.length === 0 ? (
            <div role="status">
              <EmptyState icon={Bookmark} illustration="emptyList" size="compact" headingLevel={3} title={t("noMatch")} />
            </div>
          ) : (
            <ul aria-label={t("listLabel")} className="flex min-w-0 flex-col divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card">
              {shown.map((pin) => {
                const label = pin.title.trim() || t("untitled");
                const isPending = pending.has(pin.id);
                return (
                  <li key={pin.id} data-pin-row={pin.itemType} className="flex min-w-0 items-center gap-1 px-2 py-1">
                    <Link
                      href={pin.itemType === "note" ? targetHref.note : personalItemHref(pin.itemType, pin.itemId, pin.dueOn ?? null)}
                      prefetch={false}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-[10px] px-1 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <AppTile app={pinTile(pin.itemType)} className="size-9 shrink-0 rounded-[10px]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{t(`typeLabel.${pin.itemType}`)}</span>
                      </span>
                    </Link>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 rounded-full text-foreground hover:bg-accent"
                      aria-label={t("unpin", { title: label })}
                      aria-pressed="true"
                      disabled={isPending}
                      data-unpin-button=""
                      onClick={() => void unpin(pin)}
                    >
                      <Bookmark aria-hidden="true" className="size-4 fill-current" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
