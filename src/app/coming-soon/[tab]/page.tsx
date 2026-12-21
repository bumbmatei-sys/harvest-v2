import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { freeTabs, type FreeTabId } from "@/lib/navigation";
import { communitiesEnabled } from "@/server/communities-mode";
import { optionalSession } from "@/server/page-session";
import { freeCreateOptions } from "@/server/free-create";
import { getDb } from "@/db/client";
import { PublicFrame } from "@/components/connect/public-frame";
import { EmptyState } from "@/components/empty-state";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { HarvestLogo } from "@/components/brand/harvest-logo";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
// Free app tabs that are not built yet (founder, 4 Dec 2026: all five tabs show). One shared screen for every such tab, inside the same phone menu.
const soon = ["library", "bible", "events"] as const satisfies readonly FreeTabId[];

export default async function ComingSoon({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!communitiesEnabled() || !(soon as readonly string[]).includes(tab)) notFound();
  const id = tab as typeof soon[number], def = freeTabs.find((item) => item.id === id)!;
  const t = await getTranslations("FreeApp"), shell = await getTranslations("ComponentsAppShell"), brand = (await getTranslations("Invitations"))("personalBrand");
  const session = await optionalSession().catch(() => null);
  // FA-3: signed in, the + offers what this person can create (main screens only; see freeCreateEligible).
  const create = session ? await freeCreateOptions(getDb(), session.user.id) : undefined;
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: id, signedIn: session !== null, name: session?.user.name, returnTo: `/coming-soon/${id}`, create };
  const header = <>
    <p className="hidden items-center gap-2 text-base font-semibold lg:flex"><HarvestLogo className="size-6 text-foreground" />{brand}</p>
    <FreePhoneHeader {...phone} />
  </>;
  return <PublicFrame personal notice={false} header={header} headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <h1 className="sr-only">{shell(def.label)}</h1>
    <div data-coming-soon={id}><EmptyState icon={def.icon} title={t("comingSoon")} description={t(`comingSoonBody.${id}`)} headingLevel={2} /></div>
  </PublicFrame>;
}
