"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PenLine } from "lucide-react";
import { dockAction, subscribeDockAction } from "./dock-action";
import { publishPins } from "@/components/phone-nav/pin-store";
import { PlusIcon } from "@/lib/phone-icons";
import { useTranslations } from "next-intl";
import type { PhoneCreateGroup, PhoneNavigation } from "@/lib/navigation";
import type { Audience } from "@/lib/audience";
import { resolveCompactPhone, suggestedCreateKinds } from "@/lib/compact-phone-navigation";
import { appsFromGroups, defaultFavorites, ministryAppIds, type MinistryAppId } from "@/lib/phone-apps";
import { writeLastTool } from "@/lib/phone-memory";
import { GlassRim } from "@/components/ui/glass-rim";
import { PhoneCreateMenu } from "./create-menu";
import { PhoneAppDock, dockPlusClass } from "./app-dock";

/**
 * The ministry's phone dock: Home, Inbox, People and the app grid. The pages in each group come from the compact navigation model (`resolveCompactPhone`, the one page
 * map) over the viewer's already filtered phone navigation, so the grid only opens what this person can open. The grid's Edit mode saves the Home favorites in the
 * person's own Home layout; the last tool opened is remembered on this device.
 */
export function MinistryPhoneDock({ tenantId, ministryName, user, audience, nav, pathname, favorites, create }: {
  ministryName?: string;
  tenantId: string; user: string; audience?: Audience | null; nav: PhoneNavigation; pathname: string;
  /** The saved Home favorites (null: the ministry type's defaults). */ favorites: readonly string[] | null; create: PhoneCreateGroup[];
}) {
  const t = useTranslations("ComponentsAppShell");
  // The Inbox dot: asked after hydration (and again on each page change), so a slow chat read never delays the page; a refused or failed read shows no dot.
  const [inboxUnread, setInboxUnread] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/workspaces/${tenantId}/home/unread`, { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : null))
      .then((body: { unread: boolean } | null) => setInboxUnread(body?.unread === true)).catch(() => undefined);
    return () => controller.abort();
  }, [tenantId, pathname]);
  const action = useSyncExternalStore(subscribeDockAction, dockAction, () => null);
  const model = useMemo(() => resolveCompactPhone({ mode: "ministry", nav }), [nav]);
  const fixed = useMemo(() => appsFromGroups(model.fixed, ministryAppIds).map((app) => (app.id === "inbox" && inboxUnread ? { ...app, unread: true } : app)), [model.fixed, inboxUnread]);
  const apps = useMemo(() => appsFromGroups(model.tools, ministryAppIds), [model.tools]);
  const [saved, setSaved] = useState<readonly string[] | null>(favorites);
  const openable = useMemo(() => [...fixed, ...apps].map((app) => app.id), [fixed, apps]);
  const pinned = useMemo(() => ((saved ?? defaultFavorites(audience)) as readonly string[]).filter((id) => openable.includes(id)), [saved, audience, openable]);
  const tool = apps.find((app) => app.active) ?? fixed.find((app) => app.id === "people" && app.active) ?? null;
  useEffect(() => { if (tool) writeLastTool(user, "ministry", tool.id); }, [user, tool]);
  const change = (ids: string[]) => {
    setSaved(ids);
    void fetch(`/api/workspaces/${tenantId}/home-layout/favorites`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favorites: ids as MinistryAppId[] }) }).catch(() => undefined);
  };
  // The tools' ••• sheets offer the same pin as the app grid's Edit mode.
  useEffect(() => {
    publishPins({ pinned, openable, toggle: (id) => change(pinned.includes(id) ? pinned.filter((value) => value !== id) : [...pinned, id]) });
    return () => publishPins(null);
    // `change` is new on every render and only uses the ministry's id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, openable, tenantId]);
  return <PhoneAppDock mode="ministry" user={user} pathname={pathname} fixed={fixed} apps={apps} pinned={pinned} onPinnedChange={change}
    create={action ? <button type="button" data-phone-create="" aria-label={action.label} onClick={action.run} className={`${dockPlusClass} !bg-primary !text-primary-foreground`} data-testid="dock-action"><PenLine aria-hidden="true" className="size-6" /><GlassRim /></button>
      : create.length ? <PhoneCreateMenu ministryName={ministryName} groups={create} suggested={suggestedCreateKinds(model.active)} trigger={<button type="button" data-phone-create="" aria-label={t("phoneCreate")} className={dockPlusClass}><PlusIcon aria-hidden="true" className="size-[26px] stroke-[1.75]" /><GlassRim /></button>} /> : null} />;
}
