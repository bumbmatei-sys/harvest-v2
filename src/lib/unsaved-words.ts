"use client";
/** Editors say when they hold words that are not saved, so that nothing which loads the page again is offered over them. */
import { useEffect, useId, useSyncExternalStore } from "react";

const unsaved = new Set<string>(), listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function useUnsavedWords(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    if (!dirty) return;
    unsaved.add(id); tell();
    return () => { unsaved.delete(id); tell(); };
  }, [dirty, id]);
}
export const useHasUnsavedWords = () => useSyncExternalStore(subscribe, () => unsaved.size > 0, () => false);
