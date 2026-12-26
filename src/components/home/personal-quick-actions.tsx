/** Harvest-owned: the shared QuickActionTiles (sheet6 / button-group15 outline buttons, approved 2026-12-01, re-approved for M10 on 2026-12-11; reused for FA-8 under the founder approval of 11-12 Dec 2026) with the personal Home's fixed set. Local changes: docs/ui-sources.md. */
import { useTranslations } from "next-intl";
import { personalQuickActions } from "@/lib/personal-home";
import { QuickActionTiles } from "./quick-action-tiles";

/** The personal Home's "Your space": four outline pill buttons, two to a row (prototype; FA-8). A fixed default set: the per-person choice (M19) is on the ministry Home. */
export function PersonalQuickActions({ labelledBy, tools }: { labelledBy: string; /** false: the Notes screen is closed here. */ tools: boolean }) {
  const t = useTranslations("PersonalHome.quick");
  return <div data-personal-quick=""><QuickActionTiles shape="pill" labelledBy={labelledBy} tiles={personalQuickActions.filter((action) => tools || action.id !== "notes").map(({ id, label, icon, href }) => ({ id, label: t(label), icon, href }))} /></div>;
}
