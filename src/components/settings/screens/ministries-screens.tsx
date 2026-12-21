"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Church, KeyRound, Lock, LogOut, Plus } from "lucide-react";
import { ownsMinistry } from "@/lib/ministry-landing";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingsList } from "@/components/settings/settings-list";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Membership = { tenantId: string; name: string; role: string; createdAt: string };

/** The ministries the person belongs to (the account menu's list), loaded once; `reload` after leaving one. */
function useMinistries() {
  const [list, setList] = useState<Membership[] | "error" | null>(null), [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    let live = true;
    fetch("/api/workspaces", { cache: "no-store" }).then((response) => (response.ok ? response.json() : "error")).then((body: unknown) => { if (live) setList(Array.isArray(body) ? (body as Membership[]) : "error"); }).catch(() => { if (live) setList("error"); });
    return () => { live = false; };
  }, [attempt]);
  return { list, reload };
}

/**
 * My ministries, as in the Settings reference: an intro line and the person's ministries (name, role), each opening its Membership screen (your role, status, Open
 * ministry, and Leave ministry for anyone but the owner, who transfers ownership first). Starting a ministry stays offered while they own none.
 */
export function MinistriesScreens({ currentTenantId, item, onOpen, onTitle }: { currentTenantId?: string; item: string | null; onOpen: (key: string) => void; /** The open Membership screen is titled with the ministry's name. */ onTitle: (name: string | null) => void }) {
  const t = useTranslations("SettingsDialog.panels"), s = useTranslations("SettingsScreens.ministries"), roles = useTranslations("ComponentsAppShell"), router = useRouter(), request = useRequest();
  const { list, reload } = useMinistries(), [leaving, setLeaving] = useState(false);
  const openName = item !== null && Array.isArray(list) ? (list.find((entry) => entry.tenantId === item)?.name ?? null) : null;
  useEffect(() => { onTitle(openName); return () => onTitle(null); }, [openName, onTitle]);
  if (list === null) return <div className="max-w-xl space-y-2" aria-busy="true"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>;
  if (list === "error") return <p role="alert" className="st-note">{t("ministriesFailed")}</p>;
  if (item !== null) {
    const ministry = list.find((entry) => entry.tenantId === item);
    if (!ministry) return <p className="st-note">{s("gone")}</p>;
    const owner = ministry.role === "owner";
    return <div className="max-w-xl" data-settings-screen="ministries/membership">
      <SettingsList groups={[{ id: "membership", label: s("membership"), rows: [
        { id: "role", kind: "value", icon: KeyRound, label: s("yourRole"), value: roles(`roles.${ministry.role as "owner"}`) },
        { id: "status", kind: "value", icon: Check, label: s("status"), value: s("active") },
      ] }]} />
      <div className="st-stack">
        <Button asChild variant="outline" className="min-h-12 w-full rounded-xl"><Link href={`/workspaces/${ministry.tenantId}/home?settings=ministry`} prefetch={false}>{s("open")}</Link></Button>
        {owner ? <p className="st-note"><Lock aria-hidden="true" className="size-3.5" />{s("ownerNote")}</p>
          : <button type="button" className="st-textbtn st-danger" onClick={() => setLeaving(true)}><LogOut aria-hidden="true" className="size-4" />{s("leave")}</button>}
      </div>
      <ConfirmDialog tone="destructive" open={leaving} onOpenChange={setLeaving} title={s("leaveTitle")} description={s("leaveBody", { name: ministry.name })} cancelLabel={s("cancel")} confirmLabel={s("leaveConfirm")}
        onConfirm={async () => {
          const result = await request(`/api/workspaces/${ministry.tenantId}/leave`, { method: "POST", body: {} });
          if (!result.ok) return result.error;
          notify.success(s("left", { name: ministry.name }), { id: "ministry-left" });
          reload();
          if (currentTenantId === ministry.tenantId) router.replace("/"); else onOpen("ministries");
          router.refresh();
        }} />
    </div>;
  }
  const groups = [
    ...(list.length > 0 ? [{ id: "ministries", label: s("yours"), rows: list.map((ministry) => ({ id: `ministry-${ministry.tenantId}`, kind: "open" as const, icon: Church, label: ministry.name, value: roles(`roles.${ministry.role as "owner"}`), onSelect: () => onOpen(`ministries/membership/${ministry.tenantId}`) })) }] : []),
    ...(!ownsMinistry(list) ? [{ id: "start", rows: [{ id: "start-ministry", kind: "link" as const, icon: Plus, label: t("startMinistry"), href: "/workspaces/new" }] }] : []),
  ];
  return <div className="max-w-xl" data-settings-screen="ministries">
    <p className="st-intro">{list.length === 0 ? t("noMinistries") : s("intro")}</p>
    <SettingsList groups={groups} />
  </div>;
}
