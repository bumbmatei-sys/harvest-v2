import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { searchDiscover } from "@/server/discover/public";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listPersonalPins } from "@/server/personal-pins";
import { AccountScreen } from "@/components/account/account-screen";
import { SavedItems } from "@/components/account/saved-items";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Saved items (FA-4 + personal pins): the person's private pins (`note`, `prayer`, `reminder`) and, when Discover is open, their Discover saves
 * read through Discover's own search with "saved only" (the database function shows a save only while its listing is public).
 */
export default async function Saved() {
  const session = await pageSession("personal"), t = await getTranslations("AccountScreens");
  const discoverOpen = discoverGateOpen();
  const db = getDb();
  const [pins, page] = await Promise.all([
    // Pins point at notes, prayers and reminders: none are shown where those screens are closed.
    freeCatalogEnabled() ? listPersonalPins(db, session.user.id) : Promise.resolve([]),
    discoverOpen
      ? searchDiscover(db, new URLSearchParams({ saved: "1" }), discoverRouteDeps(), session.user.id)
      : Promise.resolve({ items: [], next: null }),
  ]);
  const serializedPins = pins.map((pin) => ({
    id: pin.id,
    itemType: pin.itemType,
    dueOn: pin.dueOn,
    itemId: pin.itemId,
    title: pin.title,
    createdAt: new Date(pin.createdAt).toISOString(),
  }));
  return <AccountScreen slot="saved" title={t("saved.title")} backHref="/account/welcome">
    <SavedItems items={page.items} more={page.next !== null} pins={serializedPins} discoverOpen={discoverOpen} notes={freeCatalogEnabled()} />
  </AccountScreen>;
}
