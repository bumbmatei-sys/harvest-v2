import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { AppShell } from "@/components/app-shell";
import { StartMinistryWizard } from "@/components/start-ministry-wizard";
import { shellSettings } from "@/server/shell-settings";
import { landingFor } from "@/server/landing";
import { requestSession } from "@/server/request-session";
import { lastMinistryCookie } from "@/lib/ministry-landing";
export const dynamic = "force-dynamic";

/** Start a ministry. One account owns one ministry, so an account that already owns one goes to its landing page instead (17 Dec 2026). */
export default async function StartMinistry() {
  const session = await requestSession();
  if (!session) redirect("/sign-in");
  const db = getDb();
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const [{ ministries, owns, path }, settings] = await Promise.all([landingFor(db, session.user.id, cookieStore.get(lastMinistryCookie)?.value), shellSettings(db, session.user.id)]);
  if (owns) redirect(path);
  return <AppShell defaultOpen={defaultOpen} workspaces={ministries} email={session.user.email} name={session.user.name} settings={settings}>
    <StartMinistryWizard />
  </AppShell>;
}
