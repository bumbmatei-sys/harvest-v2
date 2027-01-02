"use client";
import { useFailure, worked } from "@/hooks/use-failure";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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

/** A page change asks for the Inbox dot at most this often. */
const unreadEveryMs = 60_000;

/**
 * The ministry's phone dock: Home, Inbox, People and the app grid. The pages in each group come from the compact navigation model (`resolveCompactPhone`, the one page
 * map) over the viewer's already filtered phone navigation, so the grid only opens what this person can open. The grid's Edit mode saves the Home favorites in the
 * person's own Home layout; the last tool opened is remembered on this device.
 */
export function MinistryPhoneDock({ tenantId, ministryName, user, audience, nav, pathname, favorites, appOrder = null, create }: {
  ministryName?: string;
  tenantId: string; user: string; audience?: Audience | null; nav: PhoneNavigation; pathname: string;
  /** The saved Home favorites (null: the ministry type's defaults). */ favorites: readonly string[] | null;
  /** The saved order of the drawer's tiles (null: the founder's). */ appOrder?: readonly string[] | null; create: PhoneCreateGroup[];
}) {
  const t = useTranslations("ComponentsAppShell");
  // The Inbox dot, asked after hydration so a slow chat read never delays the page; a refused or failed read shows no dot.
  const [inboxUnread, setInboxUnread] = useState(false);
  const action = useSyncExternalStore(subscribeDockAction, dockAction, () => null);
  const model = useMemo(() => resolveCompactPhone({ mode: "ministry", nav }), [nav]);
  const fixed = useMemo(() => appsFromGroups(model.fixed, ministryAppIds).map((app) => (app.id === "inbox" && inboxUnread ? { ...app, unread: true } : app)), [model.fixed, inboxUnread]);
  const apps = useMemo(() => appsFromGroups(model.tools, ministryAppIds), [model.tools]);
  const [saved, setSaved] = useState<readonly string[] | null>(favorites);
  // What the server holds: a save that fails puts this order back.
  const stored = useRef<readonly string[] | null>(favorites), failure = useFailure();
  const openable = useMemo(() => [...fixed, ...apps].map((app) => app.id), [fixed, apps]);
  const pinned = useMemo(() => ((saved ?? defaultFavorites(audience)) as readonly string[]).filter((id) => openable.includes(id)), [saved, audience, openable]);
  // Asked at opening, on coming back to the app and after leaving the inbox; otherwise a page change asks at most once a minute.
  const inboxOpen = fixed.some((app) => app.id === "inbox" && app.active);
  const asked = useRef({ tenantId: "", at: 0, inbox: false });
  const askUnread = useCallback(() => {
    asked.current = { ...asked.current, tenantId, at: Date.now() };
    void fetch(`/api/workspaces/${tenantId}/home/unread`, { cache: "no-store" }).then((response) => (response.ok ? response.json() : null))
      .then((body: { unread: boolean } | null) => { if (asked.current.tenantId === tenantId) setInboxUnread(body?.unread === true); }).catch(() => undefined);
  }, [tenantId]);
  useEffect(() => {
    const last = asked.current, leftInbox = last.inbox && !inboxOpen;
    asked.current = { ...last, inbox: inboxOpen };
    if (last.tenantId !== tenantId || leftInbox || Date.now() - last.at >= unreadEveryMs) askUnread();
  }, [tenantId, pathname, inboxOpen, askUnread]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") askUnread(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [askUnread]);
  const [order, setOrder] = useState<readonly string[] | null>(appOrder);
  const storedOrder = useRef<readonly string[] | null>(appOrder);
  const reorder = (ids: readonly string[]) => {
    setOrder(ids);
    void fetch(`/api/workspaces/${tenantId}/home-layout/favorites`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appOrder: ids }) })
      .then((response) => response.ok, () => false).then((ok) => {
        if (ok) { storedOrder.current = ids; worked("appOrder"); return; }
        setOrder(storedOrder.current);
        failure("appOrder", () => reorder(ids));
      });
  };
  const tool = apps.find((app) => app.active) ?? fixed.find((app) => app.id === "people" && app.active) ?? null;
  useEffect(() => { if (tool) writeLastTool(user, "ministry", tool.id); }, [user, tool]);
  const change = (ids: string[]) => {
    setSaved(ids);
    void fetch(`/api/workspaces/${tenantId}/home-layout/favorites`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favorites: ids as MinistryAppId[] }) })
      .then((response) => response.ok, () => false).then((ok) => {
        if (ok) { stored.current = ids; worked("pins"); return; }
        setSaved(stored.current);
        failure("pins", () => change(ids));
      });
  };
  // The tools' ••• sheets offer the same pin as the app grid's Edit mode.
  useEffect(() => {
    publishPins({ pinned, openable, toggle: (id) => change(pinned.includes(id) ? pinned.filter((value) => value !== id) : [...pinned, id]) });
    return () => publishPins(null);
    // `change` is new on every render and only uses the ministry's id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, openable, tenantId]);
  return <PhoneAppDock mode="ministry" user={user} pathname={pathname} fixed={fixed} apps={apps} pinned={pinned} onPinnedChange={change} order={order} onOrderChange={reorder}
    create={action ? <button type="button" data-phone-create="" aria-label={action.label} onClick={action.run} className={`${dockPlusClass} !bg-primary !text-primary-foreground`} data-testid="dock-action"><PenLine aria-hidden="true" className="size-6" /><GlassRim /></button>
      : create.length ? <PhoneCreateMenu ministryName={ministryName} groups={create} suggested={suggestedCreateKinds(model.active)} trigger={<button type="button" data-phone-create="" aria-label={t("phoneCreate")} className={dockPlusClass}><PlusIcon aria-hidden="true" className="size-[26px] stroke-[1.75]" /><GlassRim /></button>} /> : null} />;
}
