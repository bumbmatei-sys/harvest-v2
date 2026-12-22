"use client";

import { useEffect, useState } from "react";

/** Fired by the requests list after an answer, so the menu's number follows. */
export const requestsChanged = "harvest:church-requests";

/**
 * The open contact requests of the ministry on screen, from the list's own address. null: this viewer or ministry receives none
 * (not asked, or the server says there is no such list), so the menu shows no row.
 */
export function useRequestCount(tenantId: string | undefined, ask: boolean, pathname: string) {
  const [found, setFound] = useState<{ tenantId: string; open: number } | null>(null), [turn, setTurn] = useState(0);
  useEffect(() => {
    const again = () => setTurn((value) => value + 1);
    window.addEventListener(requestsChanged, again);
    return () => window.removeEventListener(requestsChanged, again);
  }, []);
  useEffect(() => {
    if (!tenantId || !ask) return;
    let stale = false;
    void fetch(`/api/workspaces/${tenantId}/inquiries`, { cache: "no-store" }).then(async (response) => {
      const open = response.ok ? (await response.json() as { items: { status: string }[] }).items.filter((item) => item.status === "sent").length : null;
      if (!stale) setFound(open === null ? null : { tenantId, open });
    }).catch(() => {});
    return () => { stale = true; };
  }, [tenantId, ask, pathname, turn]);
  return ask && found && found.tenantId === tenantId ? found.open : null;
}
