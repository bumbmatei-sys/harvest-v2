"use client";
import { createContext, useContext } from "react";

/** The ministry's People features, for forms that offer an organization. Outside a provider everything is on. */
const Organizations = createContext(true);
export function PeopleFeaturesProvider({ organizations, children }: { organizations: boolean; children: React.ReactNode }) {
  return <Organizations.Provider value={organizations}>{children}</Organizations.Provider>;
}
export const useOrganizationsOn = () => useContext(Organizations);
