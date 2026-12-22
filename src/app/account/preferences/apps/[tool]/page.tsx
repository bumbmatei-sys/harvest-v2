import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Settings } from "lucide-react";
import { pageSession } from "@/server/page-session";
import { eventsEnabled } from "@/server/events-mode";
import { AccountScreen } from "@/components/account/account-screen";
import { EmptyState } from "@/components/empty-state";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const tools = ["bible", "library", "learning", "notes", "saved", "events", "serving", "prayer", "churches", "communities", "calendar", "connect"] as const;

/** A personal tool's place in Settings. The calendar has its sync settings; a tool with none yet says so. */
export default async function ApplicationSettings({ params }: { params: Promise<{ tool: string }> }) {
  await pageSession("personal");
  const { tool } = await params, known = tools.find((item) => item === tool);
  if (!known) notFound();
  if (known === "calendar" && eventsEnabled()) redirect("/account/preferences/calendar");
  const shell = await getTranslations("ComponentsAppShell"), t = await getTranslations("AccountScreens");
  return <AccountScreen slot="application-settings" title={shell(`phoneApps.${known}`)} backHref="/account/preferences">
    <EmptyState icon={Settings} headingLevel={2} title={t("applicationSettingsSoon")} />
  </AccountScreen>;
}
