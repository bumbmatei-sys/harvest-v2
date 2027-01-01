"use client";
import { createContext } from "react";

/**
 * One more row for the account menus, decided and worded on the server (src/server/platform/staff-entry.ts). Only the people it is for are sent it: for
 * everyone else there is no provider, so nothing about it is in their page.
 */
export type ExtraMenuRow = { href: string; label: string };
export const ExtraMenuRowContext = createContext<ExtraMenuRow | null>(null);
export function ExtraMenuRowProvider({ row, children }: { row: ExtraMenuRow; children: React.ReactNode }) {
  return <ExtraMenuRowContext.Provider value={row}>{children}</ExtraMenuRowContext.Provider>;
}
