/** A screen's own main action on the phone dock: while it is published, the dock's round button does it (Email: write a new message) instead of opening the create menu. */
export type DockAction = { label: string; run: () => void };

let current: DockAction | null = null;
const listeners = new Set<() => void>();
export function publishDockAction(action: DockAction | null) { current = action; for (const listener of listeners) listener(); }
export const dockAction = () => current;
export function subscribeDockAction(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
