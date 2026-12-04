import type { Page } from "@playwright/test";

/**
 * The one shared 44px check (discover-screens, c20-recommendations, phase0-audit): visible buttons, links and fields under 44px, as
 * "TAG label WxH" lines. A control's tap area includes an absolutely positioned ::after or ::before that takes pointer events and fully
 * contains the control (an inset of 0 or a negative inset): a Discover card's or phone row's title link that covers the whole card or row
 * (the kit's stretched link) and the phone menu's invisible extension around its 32px and 34px pills. A pseudo-element smaller than the
 * control, offset from it or ignoring the pointer never counts. Hidden, off-canvas and inert controls are skipped.
 * `heightOnly` checks the height alone; by default both sides must reach 44px.
 */
export async function smallTouchTargets(page: Page, { scope = "body", heightOnly = false }: { scope?: string; heightOnly?: boolean } = {}) {
  return page.evaluate(({ selector, heightOnly }) => {
    const px = (value: string) => value.endsWith("px") ? parseFloat(value) : NaN;
    const tapBox = (element: Element) => {
      const own = element.getBoundingClientRect();
      let width = own.width, height = own.height;
      for (const pseudo of ["::after", "::before"]) {
        const style = getComputedStyle(element, pseudo);
        if (style.position !== "absolute" || style.content === "none" || style.content === "normal" || style.pointerEvents === "none") continue;
        // The pseudo-element is placed in the control itself when it is positioned, otherwise in the card or row it stretches over.
        const block = getComputedStyle(element).position !== "static" ? element
          : element.closest("[data-slot=listing-card], [data-discover-row]") ?? (element as HTMLElement).offsetParent;
        if (!block) continue;
        const [top, right, bottom, left] = [style.top, style.right, style.bottom, style.left].map(px);
        if ([top, right, bottom, left].some(Number.isNaN)) continue;
        const box = block.getBoundingClientRect();
        const area = { top: box.top + top, right: box.right - right, bottom: box.bottom - bottom, left: box.left + left };
        // Only an extension counts: the pseudo-element's box must hold the control's own box.
        if (area.top > own.top + 0.5 || area.left > own.left + 0.5 || area.bottom < own.bottom - 0.5 || area.right < own.right - 0.5) continue;
        height = Math.max(height, area.bottom - area.top);
        width = Math.max(width, area.right - area.left);
      }
      return { width, height };
    };
    return [...document.querySelectorAll(`${selector} :is(a[href],button,select,input:not([type=hidden]),[role=switch],[role=tab],[role=radio])`)].flatMap((element) => {
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      const shown = box.width > 0 && box.height > 0 && style.visibility !== "hidden" && !element.closest("[aria-hidden=true], [inert]")
        && !element.classList.contains("sr-only") && element.getAttribute("type") !== "checkbox"
        // Off-canvas panels (a closed drawer moved beside the screen) are not visible.
        && box.right > 0 && box.left < innerWidth;
      if (!shown) return [];
      const tap = tapBox(element);
      if (tap.height >= 43.5 && (heightOnly || tap.width >= 43.5)) return [];
      return [`${element.tagName} ${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30)} ${Math.round(tap.width)}x${Math.round(tap.height)}`];
    });
  }, { selector: scope, heightOnly });
}
