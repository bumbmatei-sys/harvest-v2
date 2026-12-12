/** Space the content keeps free at the bottom on phones so its last row is not hidden behind the dock (pills row 52px + tabs 64px + gaps); less
 * when the dock has no pill row (`--phone-dock-space`, set in globals.css from the dock's `data-dock-row`).
 * A plain module (not "use client") so server pages such as /discover can read the class string too. */
export const phoneDockPadding = "max-lg:pb-[calc(var(--phone-dock-space,9.5rem)+env(safe-area-inset-bottom))]";
