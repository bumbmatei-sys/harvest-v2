"use client";
import { createContext, useContext } from "react";

/** The ministry's People features, for forms and screens that offer an organization or count journey cards. Outside a provider everything is on. */
const Features = createContext({ organizations: true, pipelines: true });
export function PeopleFeaturesProvider({ organizations, pipelines, children }: { organizations: boolean; pipelines: boolean; children: React.ReactNode }) {
  return <Features.Provider value={{ organizations, pipelines }}>{children}</Features.Provider>;
}
export const useOrganizationsOn = () => useContext(Features).organizations;
export const usePipelinesOn = () => useContext(Features).pipelines;
