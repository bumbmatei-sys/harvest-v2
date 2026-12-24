/** Harvest-owned composition of installed parts: who hears of a shared service, inside the share drawer (U03-15). No new kit code. */
"use client";
import { useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import type { ServiceTeam } from "@/lib/service-team";

export function ShareReach({ reach }: { reach: ServiceTeam["reach"] }) {
  const t = useTranslations("Services");
  const groups = [["reachNotice", reach.notice], ["reachServing", reach.serving], ["reachNone", reach.none]] as const;
  if (groups.every(([, names]) => names.length === 0)) return <p className="py-3 text-sm text-muted-foreground">{t("reachNobody")}</p>;
  return <div className="flex flex-col gap-3 py-1">{groups.map(([label, names]) => names.length > 0 && <section key={label} data-service-reach={label}>
    <h3 className="px-1 pb-1 text-sm font-semibold text-muted-foreground">{t(label)}</h3>
    <ul className="overflow-hidden rounded-2xl border bg-card">{names.map((name, index) => <li key={index} className="flex min-h-12 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 last:border-b-0">
      <UserAvatar name={name || t("someone")} /><span className="min-w-0 truncate text-sm font-medium">{name || t("someone")}</span>
    </li>)}</ul>
  </section>)}</div>;
}
