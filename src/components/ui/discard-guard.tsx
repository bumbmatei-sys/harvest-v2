"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";

/** What a window's content tells its root: whether it may be left without asking about unsaved work (read by the Back button). */
export const DiscardGuard = React.createContext<React.RefObject<(() => boolean) | null> | null>(null);

/** When the window last opened, on the clock of `event.timeStamp`. */
export const OpenedAt = React.createContext<React.RefObject<number> | null>(null);
export function useOpenedAt(open: boolean) {
  const at = React.useRef(0);
  React.useLayoutEffect(() => { if (open) at.current = performance.now(); }, [open]);
  return at;
}
/**
 * A window sliding away still listens, and hears a press outside only after the press is over. When that same press opened it again (the + of the phone's
 * bar, pressed twice in a row), it is not a press outside the window it opened: without this the window closes as it appears.
 */
export function keepForOpeningPress(event: { preventDefault: () => void; detail?: { originalEvent?: Event } }, openedAt: React.RefObject<number> | null) {
  const press = event.detail?.originalEvent;
  if (openedAt && press?.type === "pointerdown" && press.timeStamp < openedAt.current) event.preventDefault();
}

/**
 * The one question before typed words are thrown away, for sheets, side panels and dialogs. Every way of dismissing asks `mayLeave` first; "Discard"
 * then closes through the hidden close button the window renders.
 */
export function useDiscardGuard({ on, busy, dirty, changed }: { on: boolean; busy: boolean; dirty: boolean | undefined; changed: () => boolean }) {
  const t = useTranslations("ComponentsUiSheet");
  const [asking, setAsking] = React.useState(false);
  const closerRef = React.useRef<HTMLButtonElement>(null), nodeRef = React.useRef<HTMLDivElement | null>(null), back = React.useRef<HTMLElement | null>(null);
  const keepNode = React.useCallback((element: HTMLDivElement | null) => { nodeRef.current = element; }, []);
  function mayLeave() {
    if (!on) return true;
    if (busy) return false;
    if (!(dirty ?? changed())) return true;
    // "Keep editing" returns to where the person was.
    const surface = nodeRef.current, active = document.activeElement;
    back.current = surface && active instanceof HTMLElement && surface.contains(active) ? active : surface;
    setAsking(true);
    return false;
  }
  const guardRef = React.useContext(DiscardGuard);
  React.useEffect(() => {
    if (!guardRef) return;
    guardRef.current = mayLeave;
    return () => { guardRef.current = null; };
  });
  /** Escape: it answers the open question (keep editing), then one asked inside the window, and only then tries to leave. */
  function escape(event: KeyboardEvent, own?: (event: KeyboardEvent) => void) {
    if (asking) { event.preventDefault(); setAsking(false); return; }
    const surface = nodeRef.current;
    const over = surface && [...document.querySelectorAll<HTMLElement>('[role="alertdialog"][data-state="open"]')].find((dialog) => !dialog.contains(surface) && !!(surface.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING));
    if (over) { event.preventDefault(); over.querySelector<HTMLElement>('[data-slot="alert-dialog-cancel"]')?.click(); return; }
    own?.(event);
    if (!event.defaultPrevented && !mayLeave()) event.preventDefault();
  }
  /** A close button inside asks too. React bubbles clicks out of portals as well: only ones inside this window count. */
  function click(event: React.MouseEvent) {
    if (event.currentTarget.contains(event.target as Node) && (event.target as Element).closest("[data-sheet-dismiss]") && !mayLeave()) { event.preventDefault(); event.stopPropagation(); }
  }
  const question = <ConfirmDialog open={asking} onOpenChange={setAsking} title={t("discardTitle")} description={t("discardBody")} confirmLabel={t("discard")} cancelLabel={t("keepEditing")}
    returnFocusRef={back} onConfirm={() => { back.current = null; closerRef.current?.click(); }} />;
  return { mayLeave, escape, click, question, closerRef, keepNode };
}
