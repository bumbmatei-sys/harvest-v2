import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { signInIsFresh, soleOwnerMinistries } from "@/server/account-deletion";
import { getTranslations } from "next-intl/server";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ownedClosingMinistries } from "@/server/ministry-closing";
import { DeleteAccountForm } from "@/components/delete-account-form";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function DeleteAccount() {
  const session = await pageSession("personal");
  const blockers = await soleOwnerMinistries(getDb(), session.user.id);
  // A closing ministry no longer blocks deletion; its only owner is told that nobody can keep it afterwards.
  const closingSole = (await ownedClosingMinistries(getDb(), session.user.id)).some((ministry) => ministry.soleOwner);
  const screens = await getTranslations("AccountScreens"), title = (await getTranslations("FreeApp"))("deleteAccount"), brand = (await getTranslations("Invitations"))("personalBrand");
  // Phones: the shared detail header (back arrow and the screen's name); desktop keeps the brand row.
  return <DiscoverFrame signedIn tab="profile" brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-16 lg:py-16"><div className="max-w-xl max-lg:mx-auto max-lg:space-y-5">
    <AccountPhoneHeader title={title} backHref="/account/preferences" backLabel={screens("back")} />
    <DeleteAccountForm closingSole={closingSole} fresh={signInIsFresh(session.session.createdAt)} blockers={blockers.map((ministry) => ({ id: ministry.id, name: ministry.name }))} />
  </div></DiscoverFrame>;
}
