"use client";

import { useEffect, useState } from "react";

/** Fired by the requests list after an answer, so the menu's number follows. */
export const requestsChanged = "harvest:church-requests";

/**
 * The open contact requests of the ministry on screen. null: this viewer or ministry receives none, so the menu shows no row. Asked once for each
 * ministry, again after an answer in the list and when the window is returned to; never on every page.
 */
export function useRequestCount(tenantId: string | undefined, ask: boolean) {
  const [found, setFound] = useState<{ tenantId: string; open: number } | null>(null), [turn, setTurn] = useState(0);
  useEffect(() => {
    const again = () => setTurn((value) => value + 1);
    window.addEventListener(requestsChanged, again);
    window.addEventListener("focus", again);
    return () => { window.removeEventListener(requestsChanged, again); window.removeEventListener("focus", again); };
  }, []);
  useEffect(() => {
    if (!tenantId || !ask) return;
    let stale = false;
    void fetch(`/api/workspaces/${tenantId}/inquiries?count=1`, { cache: "no-store" }).then(async (response) => {
      const open = response.ok ? (await response.json() as { open: number | null }).open : null;
      if (!stale) setFound(open === null ? null : { tenantId, open });
    }).catch(() => {});
    return () => { stale = true; };
  }, [tenantId, ask, turn]);
  return ask && found && found.tenantId === tenantId ? found.open : null;
}
