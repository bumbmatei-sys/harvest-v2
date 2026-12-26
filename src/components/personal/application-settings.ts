"use client";
import { useTranslations } from "next-intl";
import { Settings } from "lucide-react";
import type { PhoneAction } from "@/components/phone-nav/phone-more-sheet";

/**
 * The calendar's ••• row "Application settings": calendar sync in Settings, opened over the calendar itself. The other personal tools have no settings
 * of their own, so they offer no row (nothing leads to an empty page).
 */
export function useCalendarSettings(sync: boolean): PhoneAction {
  const t = useTranslations("ComponentsAppShell");
  return { id: "application-settings", label: t("applicationSettings"), icon: Settings, href: "/account/calendar?settings=calendar", hidden: !sync };
}
