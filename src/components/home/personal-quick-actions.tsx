/** Harvest-owned: the shared QuickActionTiles (sheet6 / button-group15 tiles, approved 2026-12-01, re-approved for M10 on 2026-12-11) with the personal Home's fixed set. Local changes: docs/ui-sources.md. */
import { useTranslations } from "next-intl";
import { personalQuickActions } from "@/lib/personal-home";
import { QuickActionTiles } from "./quick-action-tiles";

/** The personal Home's row of four square action tiles (Eden 31). A fixed default set: the per-person choice (M19) is on the ministry Home. */
export function PersonalQuickActions({ labelledBy }: { labelledBy: string }) {
  const t = useTranslations("PersonalHome.quick");
  return <div data-personal-quick=""><QuickActionTiles labelledBy={labelledBy} tiles={personalQuickActions.map(({ id, label, icon, href }) => ({ id, label: t(label), icon, href }))} /></div>;
}
