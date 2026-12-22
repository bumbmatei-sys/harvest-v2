import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getProfile } from "@/server/profile";
import { listWorkspaces } from "@/server/workspaces";
import { shellSettings } from "@/server/shell-settings";
import { phoneMenuEnabled } from "@/server/phone-menu";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { AppShell } from "@/components/app-shell";
import { ProfileForm } from "@/components/profile-form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default async function ProfilePage() {
  const session = await pageSession(), db = getDb(), t = await getTranslations("Profile");
  const [profile, workspaces, settings] = await Promise.all([getProfile(db, session.user.id), listWorkspaces(db, session.user.id), shellSettings(db, session.user.id)]);
  return <AppShell defaultOpen={(await cookies()).get("sidebar_state")?.value !== "false"} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={settings} phoneMenu={phoneMenuEnabled()} unifiedNav={unifiedNavEnabled()}>
    <div className="max-w-xl space-y-6"><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <Card><CardHeader><CardTitle>{t("preferences")}</CardTitle><CardDescription>{profile.email}</CardDescription></CardHeader><CardContent><ProfileForm current={profile.locale} /></CardContent></Card>
    </div>
  </AppShell>;
}
