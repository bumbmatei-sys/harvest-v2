"use client";
import { useTranslations } from "next-intl";
import { Settings } from "lucide-react";
import type { PhoneAction } from "@/components/phone-nav/phone-more-sheet";

/** The ••• sheet's "Application settings" row of a personal tool: that tool's place in Settings (`/account/preferences/apps/<tool>`). */
export function useApplicationSettings(tool: "bible" | "library" | "learning" | "notes" | "saved" | "events" | "serving" | "prayer" | "churches" | "communities" | "calendar" | "connect"): PhoneAction {
  const t = useTranslations("ComponentsAppShell");
  return { id: "application-settings", label: t("applicationSettings"), icon: Settings, href: `/account/preferences/apps/${tool}` };
}
