import { getTranslations } from "next-intl/server";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { AccountPhoneHeader } from "./account-phone-header";

/**
 * A free-app account screen (FA-4: preferences, appearance, notifications, saved items, help, purchases). Desktop is the free app's member shell with the
 * page title, as the other account pages. Phones get a native full screen: no top pill, no dock and no breadcrumbs, only the back bar with the
 * screen's name (the h1 stays for screen readers).
 */
export async function AccountScreen({ title, desktopTitle, backHref, children, action, slot, wide = false }: { title: string; backHref: string; children: React.ReactNode; action?: React.ReactNode; slot: string;
  /** The page's name in the desktop menu, where it differs from the phone screen's. */ desktopTitle?: string;
  /** Fills the width on desktop (a page that had a full-width layout before FA-4, such as Purchases). */ wide?: boolean }) {
  const brand = (await getTranslations("Invitations"))("personalBrand"), t = await getTranslations("AccountScreens");
  return <DiscoverFrame signedIn tab="profile" titleAligned brand={brand} headerClassName="max-lg:hidden"
    mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:py-16">
    <div className={`mx-auto w-full max-w-2xl space-y-5 lg:space-y-6 ${wide ? "lg:max-w-none" : ""}`} data-account-screen={slot}>
      <AccountPhoneHeader title={title} backHref={backHref} backLabel={t("back")} action={action} />
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{desktopTitle ? <><span className="lg:hidden">{title}</span><span className="max-lg:hidden">{desktopTitle}</span></> : title}</h1>
      {children}
    </div>
  </DiscoverFrame>;
}
