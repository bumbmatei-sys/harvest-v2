"use client";
import { createContext, useContext, useEffect } from "react";

/** How a screen tells the Settings pop-up that leaving now would lose something, so it asks first. */
export const SettingsUnsaved = createContext<(unsaved: boolean) => void>(() => {});

export function useUnsavedGuard(unsaved: boolean) {
  const report = useContext(SettingsUnsaved);
  useEffect(() => { report(unsaved); }, [unsaved, report]);
  useEffect(() => () => report(false), [report]);
}
