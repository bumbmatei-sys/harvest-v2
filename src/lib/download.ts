import type { MouseEvent } from "react";
import { sharedMessage } from "@/i18n/errors";
import { notify } from "@/lib/toast";

/**
 * Starting a data file that counts toward the hourly download limit (docs/setup/switches.md). The link stays a plain link, which works
 * without script; with script the limit is asked first, so a refusal is said on screen instead of being saved as the file. The file itself
 * is still the browser's own download: nothing is read into memory here.
 */
const allowanceAddress = "/api/account/export-allowance";
/** How long the same file cannot be started again after the browser was handed it. */
const settledMs = 1500;
const busy = new Set<string>();

/** The limit's words for a refused download, with the time to wait from the answer; null for any other answer. */
export function exportLimitMessage(response: Response) {
  if (response.status !== 429) return null;
  const seconds = Number(response.headers.get("retry-after")) || 60;
  return sharedMessage("Errors.tooManyExportsTryAgain", { minutes: Math.max(1, Math.ceil(seconds / 60)) });
}

function follow(href: string) {
  const link = document.createElement("a");
  link.href = href; link.download = "";
  document.body.append(link); link.click(); link.remove();
}

/** Asks, then starts the download or says why not. A file already on its way is not started twice. */
export async function startDownload(href: string, source?: HTMLElement) {
  if (busy.has(href)) return;
  busy.add(href);
  source?.setAttribute("aria-busy", "true");
  let started = false;
  try {
    const refused = await fetch(allowanceAddress, { cache: "no-store" }).then(exportLimitMessage, () => null);
    if (refused) notify.error(refused);
    else { follow(href); started = true; }
  } finally {
    source?.removeAttribute("aria-busy");
    // A menu stays open while its item is busy (the held click does not close it); close it now, as its own Escape key does.
    if (source?.isConnected && source.getAttribute("role") === "menuitem") source.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    if (started) setTimeout(() => busy.delete(href), settledMs);
    else busy.delete(href);
  }
}

/** The click handler of a download link. A click meant for a new tab or window is left to the browser. */
export function downloadOnClick(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void startDownload(event.currentTarget.getAttribute("href")!, event.currentTarget);
}
