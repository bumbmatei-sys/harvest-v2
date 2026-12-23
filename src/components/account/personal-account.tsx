import { PersonalSettings } from "@/components/account/personal-settings";
import { getDb } from "@/db/client";
import { enabledNavFeatures } from "@/server/nav-features";
import { optionalSession } from "@/server/page-session";
import { shellSettings } from "@/server/shell-settings";

/** Around a signed-in page of the free app: what its Settings pop-up and account menu need to know about the person. */
export async function PersonalAccount({ children }: { children: React.ReactNode }) {
  const session = await optionalSession();
  if (!session) return children;
  const settings = await shellSettings(getDb(), session.user.id);
  return <PersonalSettings email={session.user.email} name={session.user.name} features={enabledNavFeatures()} settings={settings}>{children}</PersonalSettings>;
}
