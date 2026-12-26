"use client";
import { useFailure } from "@/hooks/use-failure";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PlusIcon } from "@/lib/phone-icons";
import { useTranslations } from "next-intl";
import type { PhoneCreateGroup, PhoneNavigation, PhoneTab } from "@/lib/navigation";
import { resolveCompactPhone } from "@/lib/compact-phone-navigation";
import { defaultPersonalFavorites, personalApps, type PersonalAppGates } from "@/lib/phone-apps";
import { writeLastTool } from "@/lib/phone-memory";
import { userKey } from "@/lib/scroll-memory";
import { GlassRim } from "@/components/ui/glass-rim";
import { PhoneCreateMenu } from "./create-menu";
import { PhoneAppDock, dockPlusClass } from "./app-dock";

/** The row each personal screen suggests first in the + sheet (navigation reference, `create()`): the open tool or dock destination. */
const suggestedHere: Record<string, readonly string[]> = { connect: ["newMessage"], calendar: ["personalReminder"], prayer: ["prayer"], notes: ["personalNote"] };

/**
 * The personal app\'s phone dock (founder\'s navigation reference): Home, Discover, Connect and the app grid, with the same component as the ministry\'s; the page groups come from the compact navigation model (`resolveCompactPhone`)
 * and the screens outside it (`personalApps`). A tool without a screen yet (Serving) is shown disabled; a gated screen (Connect, Churches, Saved, My communities)
 * shows only while its gate, read by the page on the server, is open. Pins are kept on the person's own profile (`/api/account/home-prefs`, 0263), so they follow
 * the person across devices; the last tool stays on this device.
 */
export function PersonalPhoneDock({ name, nav, search, create, gates }: { name?: string; nav: PhoneNavigation; search: readonly PhoneTab[]; create: PhoneCreateGroup[]; gates?: PersonalAppGates }) {
  const t = useTranslations("ComponentsAppShell");
  const pathname = usePathname(), user = userKey(name);
  const [saved, setSaved] = useState<string[] | null>(null);
  // What the server holds: a save that fails puts this order back.
  const stored = useRef<string[] | null>(null), failure = useFailure();
  useEffect(() => {
    let live = true;
    // Signed-out visitors have no profile: the read is refused and the defaults stay.
    void fetch("/api/account/home-prefs", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((prefs: { favorites: string[] | null } | null) => { if (live && prefs) { stored.current = prefs.favorites; setSaved(prefs.favorites); } }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const pinned = saved ?? [...defaultPersonalFavorites];
  const model = useMemo(() => resolveCompactPhone({ mode: "personal", nav, search }), [nav, search]);
  const { fixed, apps } = useMemo(() => personalApps(model, pathname, gates), [model, pathname, gates]);
  const tool = apps.find((app) => app.active);
  const here = tool?.id ?? fixed.find((app) => app.active)?.id;
  const suggested = useMemo(() => new Set(here ? suggestedHere[here] ?? [] : []), [here]);
  useEffect(() => { if (tool && !tool.offGrid) writeLastTool(user, "personal", tool.id); }, [user, tool]);
  const change = (ids: string[]) => {
    setSaved(ids);
    void fetch("/api/account/home-prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favorites: ids }) })
      .then((response) => response.ok, () => false).then((ok) => {
        if (ok) { stored.current = ids; return; }
        setSaved(stored.current);
        failure("pins", () => change(ids));
      });
  };
  return <PhoneAppDock mode="personal" user={user} pathname={pathname} fixed={fixed} apps={apps} pinned={pinned} onPinnedChange={change}
    create={create.length ? <PhoneCreateMenu groups={create} suggested={suggested} personal trigger={<button type="button" data-phone-create="" aria-label={t("phoneCreate")} className={dockPlusClass}><PlusIcon aria-hidden="true" className="size-[26px] stroke-[1.75]" /><GlassRim /></button>} /> : null} />;
}
