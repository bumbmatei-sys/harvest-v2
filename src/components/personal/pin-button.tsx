/** Harvest-owned composition of the shadcn Button over the person's pins route; no kit code. The mockup's "Save bookmark" / "Remove from Saved" in an item's sheet. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkMinus } from "lucide-react";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { sheetSecondary } from "@/components/personal/tool-screen";

/** Pins one of the person's own items (`note`, `prayer`, `reminder`) to Saved, or removes it. Draws nothing until it knows which, or when that cannot be read. */
export function PinButton({ itemType, itemId, menu = false }: { itemType: "note" | "prayer" | "reminder"; itemId: string; /** Drawn as a row of a dropdown menu (desktop), which stays open so the answer is seen. */ menu?: boolean }) {
  const t = useTranslations("AccountScreens.saved");
  const [pinned, setPinned] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/account/pins", { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : null))
      .then((body: { pins: { itemType: string; itemId: string }[] } | null) => { if (body) setPinned(body.pins.some((pin) => pin.itemType === itemType && pin.itemId === itemId)); }).catch(() => undefined);
    return () => controller.abort();
  }, [itemType, itemId]);
  if (pinned === null) return null;
  async function toggle() {
    setBusy(true); setFailed(false);
    const response = await fetch("/api/account/pins", { method: pinned ? "DELETE" : "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ itemType, itemId }) }).catch(() => null);
    if (response?.ok) setPinned(!pinned); else setFailed(true);
    setBusy(false);
  }
  if (menu) return <>
    <DropdownMenuItem disabled={busy} className="min-h-11" data-pin={pinned ? "on" : "off"} onSelect={(event) => { event.preventDefault(); void toggle(); }}>{pinned ? <BookmarkMinus aria-hidden="true" /> : <Bookmark aria-hidden="true" />}{pinned ? t("remove") : t("saveBookmark")}</DropdownMenuItem>
    {failed && <DropdownMenuLabel role="alert" className="text-xs text-destructive">{t("saveFailed")}</DropdownMenuLabel>}
  </>;
  return <>
    {failed && <Alert variant="destructive" role="alert"><AlertDescription>{t("saveFailed")}</AlertDescription></Alert>}
    <Button type="button" variant="secondary" disabled={busy} className={sheetSecondary} data-pin={pinned ? "on" : "off"} onClick={() => void toggle()}>{pinned ? t("remove") : t("saveBookmark")}</Button>
  </>;
}
