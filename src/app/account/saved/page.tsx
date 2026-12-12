import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { searchDiscover } from "@/server/discover/public";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { SavedItems } from "@/components/account/saved-items";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Saved items (FA-4): the person's Discover saves, read through Discover's own search with "saved only" (the database function shows a save only while its
 * listing is public). The first page; the rest open in Discover's saved view.
 */
export default async function Saved() {
  if (!discoverGateOpen()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("AccountScreens");
  const page = await searchDiscover(getDb(), new URLSearchParams({ saved: "1" }), discoverRouteDeps(), session.user.id);
  return <AccountScreen slot="saved" title={t("saved.title")} backHref="/account/welcome">
    <SavedItems items={page.items} more={page.next !== null} />
  </AccountScreen>;
}
