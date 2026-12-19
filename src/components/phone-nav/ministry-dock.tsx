"use client";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PhoneCreateGroup, NavFeature } from "@/lib/navigation";
import type { Audience } from "@/lib/audience";
import { defaultFavorites, resolveMinistryApps, type MinistryAppId } from "@/lib/phone-apps";
import { writeLastTool } from "@/lib/phone-memory";
import { PhoneCreateMenu } from "./create-menu";
import { PhoneAppDock, dockPlusClass, type DockApp } from "./app-dock";

/**
 * The ministry's phone dock: Home, Inbox, People and the app grid, filtered by what this person can open (`resolveMinistryApps`: role, access area, audience,
 * enabled modules). The grid's Edit mode saves the Home favorites in the person's own Home layout; the last tool opened is remembered on this device.
 */
export function MinistryPhoneDock({ tenantId, user, role, audience, features, pathname, favorites, create }: {
  tenantId: string; user: string; role?: string; audience?: Audience | null; features: readonly NavFeature[]; pathname: string;
  /** The saved Home favorites (null: the ministry type's defaults). */ favorites: readonly string[] | null; create: PhoneCreateGroup[];
}) {
  const t = useTranslations("ComponentsAppShell");
  const resolved = useMemo(() => resolveMinistryApps({ tenantId, role, audience, features, pathname }), [tenantId, role, audience, features, pathname]);
  const openable = useMemo(() => resolved.all.map((app) => app.id), [resolved]);
  const [saved, setSaved] = useState<readonly string[] | null>(favorites);
  const pinned = useMemo(() => ((saved ?? defaultFavorites(audience)) as readonly string[]).filter((id) => openable.includes(id)), [saved, audience, openable]);
  const tool = resolved.tools.find((app) => app.active) ?? (resolved.dock.find((app) => app.id === "people" && app.active) ?? null);
  useEffect(() => { if (tool) writeLastTool(user, "ministry", tool.id); }, [user, tool]);
  const fixed: DockApp[] = resolved.dock;
  const change = (ids: string[]) => {
    setSaved(ids);
    void fetch(`/api/workspaces/${tenantId}/home-layout/favorites`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favorites: ids as MinistryAppId[] }) }).catch(() => undefined);
  };
  return <PhoneAppDock mode="ministry" user={user} pathname={pathname} fixed={fixed} apps={resolved.tools} pinned={pinned} onPinnedChange={change}
    create={create.length ? <PhoneCreateMenu groups={create} trigger={<button type="button" data-phone-create="" aria-label={t("phoneCreate")} className={dockPlusClass}><Plus aria-hidden="true" className="size-[26px] stroke-[1.75]" /></button>} /> : null} />;
}
