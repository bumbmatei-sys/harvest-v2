"use client";
import { useEffect } from "react";

const changed = "harvest-social-accounts";
/** Said after an account is connected or switched, so a screen behind the Settings pop-up shows it without a reload. */
export const announceAccountsChanged = () => { window.dispatchEvent(new Event(changed)); };
export function useAccountsChanged(reload: () => void) {
  useEffect(() => {
    window.addEventListener(changed, reload);
    return () => window.removeEventListener(changed, reload);
  }, [reload]);
}
