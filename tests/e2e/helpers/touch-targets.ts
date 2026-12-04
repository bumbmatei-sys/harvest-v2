import type { Page } from "@playwright/test";

/**
 * Visible buttons, links and fields under 44px, as "TAG label WxH" lines (extracted from discover-screens, shared with phase0-audit).
 * A control's tap area includes an absolutely positioned ::after or ::before: a card's title link that covers the whole card (the kit's
 * stretched link, measured on the card) and the phone menu's invisible extension around its 32px and 34px pills.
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
        if (style.position !== "absolute" || style.content === "none" || style.content === "normal") continue;
        // The pseudo-element is placed in the control itself when it is positioned, otherwise in the card (or nearest positioned ancestor) it stretches over.
        const block = getComputedStyle(element).position !== "static" ? element
          : element.closest("[data-slot=listing-card]") ?? (element as HTMLElement).offsetParent ?? document.documentElement;
        const box = block.getBoundingClientRect();
        const [top, bottom, left, right] = [style.top, style.bottom, style.left, style.right].map(px);
        const h = Number.isNaN(top) || Number.isNaN(bottom) ? px(style.height) : box.height - top - bottom;
        const w = Number.isNaN(left) || Number.isNaN(right) ? px(style.width) : box.width - left - right;
        if (!Number.isNaN(h)) height = Math.max(height, h);
        if (!Number.isNaN(w)) width = Math.max(width, w);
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
