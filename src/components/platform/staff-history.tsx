"use client";
/** Harvest-owned composition of the team rows (harvest-team `hist`). Notes: docs/ui-sources/harvest-team-check.md. */
import { useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { StaffCard, StaffInitials, StaffRow, StaffSection } from "@/components/platform/staff-rows";
import type { HistoryEntry } from "@/server/platform/screens";

const never = () => () => {};
const actions = ["giving_standing_hide", "giving_standing_restore", "help_answer", "help_open", "help_picture", "help_state", "help_publish", "help_remove", "church_directory_verify", "church_directory_unverify",
  "church_referral_pause", "church_referral_resume", "community_takedown_hide", "community_takedown_restore", "community_appeal_declined", "discover_standing_suspend", "discover_standing_restore",
  "minister_directory_suspend", "minister_directory_restore", "reading_plan_published", "ministries_search", "ministries_open", "staff_invite", "staff_invite_revoke", "staff_join", "staff_grant", "staff_revoke",
  "staff_role", "staff_check_added", "staff_check_codes", "staff_check_failed", "staff_check_recovery", "staff_check_removed", "staff_check_reset"] as const;
/** The label of a stored action name; one this list does not know yet reads as "Did something". */
const actionKey = (action: string) => { const key = action.startsWith("staff.role.") ? "staff_role" : action.replaceAll(".", "_"); return actions.find((known) => known === key) ?? "other"; };

/** History by day, in the reader's own time. */
export function StaffHistory({ entries }: { entries: HistoryEntry[] }) {
  const t = useTranslations("StaffScreens.history"), format = useFormatter();
  const mounted = useSyncExternalStore(never, () => true, () => false);
  // Days and times are the reader's, so the server draws nothing here.
  if (!mounted) return null;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const day = (value: string | Date) => new Date(value).toDateString();
  const today = day(new Date()), yesterday = day(new Date(new Date(today).getTime() - 1000));
  const groups = new Map<string, HistoryEntry[]>();
  for (const entry of entries) groups.set(day(entry.at), [...(groups.get(day(entry.at)) ?? []), entry]);
  return <>{[...groups].map(([key, list]) => <StaffSection key={key} label={key === today ? t("today") : key === yesterday ? t("yesterday") : format.dateTime(new Date(list[0]!.at), { month: "long", day: "numeric", timeZone: zone })} data-staff-history="">
    <StaffCard>{list.map((entry) => <StaffRow key={entry.id} lead={<StaffInitials name={entry.actor} round />} title={t(`actions.${actionKey(entry.action)}`, { target: entry.target ?? t("someone") })}
      sub={t("line", { who: entry.actor.split(" ")[0] ?? entry.actor, time: format.dateTime(new Date(entry.at), { hour: "numeric", minute: "2-digit", timeZone: zone }) })} />)}</StaffCard>
  </StaffSection>)}</>;
}
