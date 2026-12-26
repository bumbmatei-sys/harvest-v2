/** Whether sign-up is by invitation (server/signup-gate). The code step then says so to everyone, so it tells nothing about one address. */
"use client";
import { createContext, useContext } from "react";

const InvitationOnly = createContext(false);
export function InvitationOnlyProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  return <InvitationOnly.Provider value={enabled}>{children}</InvitationOnly.Provider>;
}
export const useInvitationOnly = () => useContext(InvitationOnly);
