import { useSyncExternalStore } from "react";

/** The app is shown in dark, whether the person chose it or their device did. */
export function useAppDark() {
  return useSyncExternalStore(watch, () => document.documentElement.classList.contains("dark") || document.documentElement.dataset.theme === "dark", () => false);
}
function watch(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  return () => observer.disconnect();
}
