/** Harvest-owned composition, no kit code of its own: the shared Settings pop-up's provider for the free app. */
"use client";
import { useFailure } from "@/hooks/use-failure";
import { createContext, useContext, useState } from "react";
import { SettingsProvider } from "@/components/settings/settings-host";
import type { NavFeature } from "@/lib/navigation";
import type { ShellSettings } from "@/lib/settings-sections";
import { signOut as signOutDevice } from "@/lib/sign-out";

export type PersonalViewer = { email: string; name: string; busy: boolean; signOut: () => void };
const Viewer = createContext<PersonalViewer | null>(null);
/** Who is signed in to the free app, for its account menu; null where the free app's frame is not around the page. */
export const usePersonalViewer = () => useContext(Viewer);

/** The same Settings pop-up as the ministry app, with no ministry open: only the person's own sections. */
export function PersonalSettings({ email, name, features, settings, children }: { email: string; name: string; /** The switched-on modules, so a row that works never reads "Coming soon". */ features: readonly NavFeature[]; settings: ShellSettings; children: React.ReactNode }) {
  // A frame inside another one (a page and its parts) keeps the outer pop-up: one address parameter, one dialog.
  const outer = useContext(Viewer);
  const [busy, setBusy] = useState(false), failure = useFailure();
  async function signOut() {
    setBusy(true);
    // Null: the person chose to stay signed in. Anything else that is not a sign-out is said, and they stay signed in.
    try {
      const result = await signOutDevice();
      if (result && !result.error) { window.location.replace("/discover"); return; }
      if (result) failure("signOut", () => void signOut());
    } catch { failure("signOut", () => void signOut()); }
    setBusy(false);
  }
  if (outer) return children;
  return <Viewer value={{ email, name, busy, signOut: () => void signOut() }}>
    <SettingsProvider shell={{ email, name, onSignOut: () => void signOut(), signingOut: busy, features, settings }}>{children}</SettingsProvider>
  </Viewer>;
}
