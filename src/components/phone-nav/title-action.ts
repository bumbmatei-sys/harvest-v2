import type { PhonePage } from "./phone-header";

/** A screen's own title on the phone header: while it is published the title shows it and opens the screen's drawer, which also lists the app's pages (Email: the folder, then Messages). */
export type TitleAction = { title: string; run: (pages: readonly PhonePage[]) => void };

let current: TitleAction | null = null;
const listeners = new Set<() => void>();
export function publishTitleAction(action: TitleAction | null) { current = action; for (const listener of listeners) listener(); }
export const titleAction = () => current;
export function subscribeTitleAction(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
