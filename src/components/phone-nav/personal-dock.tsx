"use client";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PhoneCreateGroup } from "@/lib/navigation";
import { personalDock, personalTools } from "@/lib/phone-apps";
import { PHONE_MEMORY_EVENT, readPersonalFavorites, writeLastTool, writePersonalFavorites } from "@/lib/phone-memory";
import { userKey } from "@/lib/scroll-memory";
import { PhoneCreateMenu } from "./create-menu";
import { PhoneAppDock, dockPlusClass, type DockApp } from "./app-dock";

/** What a person pins before choosing: the first tools of the reference that have a screen. */
const defaultPersonalFavorites = ["bible", "learning", "notes", "events"];
const subscribe = (listener: () => void) => { window.addEventListener(PHONE_MEMORY_EVENT, listener); window.addEventListener("storage", listener); return () => { window.removeEventListener(PHONE_MEMORY_EVENT, listener); window.removeEventListener("storage", listener); }; };

/**
 * The personal app's phone dock (founder's navigation reference): Home, Discover, Connect and the app grid, with the same component as the ministry's. A tool without a
 * screen yet (Connect, Serving, Prayer, Churches, Calendar) is shown disabled. Pins are kept on this device (the personal app has no ministry to hold them).
 */
export function PersonalPhoneDock({ name, create }: { name?: string; create: PhoneCreateGroup[] }) {
  const t = useTranslations("ComponentsAppShell");
  const pathname = usePathname(), user = userKey(name);
  const allowed = useMemo(() => personalTools.filter((tool) => tool.href !== null).map((tool) => tool.id), []);
  const raw = useSyncExternalStore(subscribe, useCallback(() => JSON.stringify(readPersonalFavorites(user, allowed)), [user, allowed]), () => "null");
  const pinned = (JSON.parse(raw) as string[] | null) ?? defaultPersonalFavorites;
  const fixed: DockApp[] = personalDock.map((app) => ({ ...app, active: app.active(pathname) }));
  const apps: DockApp[] = personalTools.map((app) => ({ ...app, active: app.active(pathname) }));
  const tool = apps.find((app) => app.active);
  useEffect(() => { if (tool) writeLastTool(user, "personal", tool.id); }, [user, tool]);
  return <PhoneAppDock mode="personal" user={user} pathname={pathname} fixed={fixed} apps={apps} pinned={pinned} onPinnedChange={(ids) => writePersonalFavorites(user, ids)}
    create={create.length ? <PhoneCreateMenu groups={create} trigger={<button type="button" data-phone-create="" aria-label={t("phoneCreate")} className={dockPlusClass}><Plus aria-hidden="true" className="size-[26px] stroke-[1.75]" /></button>} /> : null} />;
}
