"use client";
import { BookOpen, Bell, Church, CircleHelp, SlidersHorizontal, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { HelpFaq } from "@/components/account/help-faq";
import { SettingsList } from "@/components/settings/settings-list";

/**
 * Help, as in the Settings reference, with the parts that work today: Frequently asked questions (the free app's answers, the shared accordion) and Getting started
 * (rows that open the Settings screens a new person needs). Contact support, Report a problem, Terms and About wait for a decided support address and approved documents.
 */
export function HelpScreens({ screen, ministry, onOpen }: { screen: string | null; ministry: boolean; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.help"), list = useTranslations("SettingsDialog.screens");
  if (screen === "faq") return <div className="max-w-xl" data-settings-screen="help/faq"><HelpFaq settings /></div>;
  if (screen === "start") return <div className="max-w-xl" data-settings-screen="help/start">
    <SettingsList groups={[{ id: "explore", label: t("explore"), rows: [
      { id: "profile", kind: "open", icon: UserRound, label: t("profile"), onSelect: () => onOpen("profile") },
      { id: "preferences", kind: "open", icon: SlidersHorizontal, label: t("preferences"), onSelect: () => onOpen("account/language") },
      { id: "notifications", kind: "open", icon: Bell, label: t("notifications"), onSelect: () => onOpen("notifications") },
      ...(ministry ? [{ id: "ministry", kind: "open" as const, icon: Church, label: t("ministry"), onSelect: () => onOpen("ministry") }] : []),
    ] }]} />
  </div>;
  return <div className="max-w-xl" data-settings-screen="help">
    <SettingsList groups={[{ id: "get-help", label: t("getHelp"), rows: [
      { id: "faq", kind: "open", icon: CircleHelp, label: list("help/faq"), onSelect: () => onOpen("help/faq") },
      { id: "start", kind: "open", icon: BookOpen, label: list("help/start"), onSelect: () => onOpen("help/start") },
    ] }]} />
  </div>;
}
