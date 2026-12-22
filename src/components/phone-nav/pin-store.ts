/** The ministry dock's pins, shared with the ••• sheets of the tools: the dock owns the list and its save, a sheet only asks it to change. No UI. */
"use client";
import { useSyncExternalStore } from "react";

export type Pins = { pinned: readonly string[]; openable: readonly string[]; toggle: (app: string) => void };
let current: Pins | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function publishPins(pins: Pins | null) {
  current = pins;
  listeners.forEach((listener) => listener());
}
export const usePins = () => useSyncExternalStore(subscribe, () => current, () => null);
