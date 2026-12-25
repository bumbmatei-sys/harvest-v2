/**
 * Says a short result to screen readers only, where the screen already shows it (a button that changed). The region stays in the page, outside any
 * open sheet: a modal keeps `aria-live` regions readable.
 */
export function announce(text: string) {
  if (typeof document === "undefined") return;
  let region = document.querySelector<HTMLElement>("[data-announcer]");
  if (!region) {
    region = document.createElement("div");
    region.dataset.announcer = "";
    region.className = "sr-only";
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  const target = region;
  target.textContent = "";
  if (text) window.setTimeout(() => { target.textContent = text; }, 50);
}
