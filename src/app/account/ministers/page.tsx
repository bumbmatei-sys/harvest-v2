import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DirectorySwitch } from "@/components/directory-switch";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { MinisterDirectory } from "@/components/ministers/minister-directory";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { freeCreateOptions } from "@/server/free-create";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { pageSession } from "@/server/page-session";
import { unifiedNavEnabled } from "@/server/unified-nav";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Public minister profiles, for a signed-in person: the same screen as Churches, only the list differs. */
export default async function Ministers() {
  if (!ministerDirectoryEnabled()) notFound();
  const session = await pageSession("personal");
  const t = await getTranslations("Ministers"), brand = (await getTranslations("Invitations"))("personalBrand");
  const both = churchDirectoryListingEnabled();
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "discover", page: "churches", ...(both ? { directorySwitch: true } : { title: t("title") }), signedIn: true, name: session.user.name, returnTo: "/account/ministers", create: await freeCreateOptions(getDb(), session.user.id) };
  return <DiscoverFrame signedIn tab="home" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 lg:!pb-0 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div data-account-screen="ministers">
      <MinisterDirectory base="/api/account/ministers" signInHref="/sign-in?personal=1" fill="lg:min-h-[calc(100dvh-11rem)]"
        personal={{ title: t("title"), switcher: both ? <DirectorySwitch current="ministers" /> : null }} />
    </div>
  </DiscoverFrame>;
}
