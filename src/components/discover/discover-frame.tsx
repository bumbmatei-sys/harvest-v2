import { PersonalAccount } from "@/components/account/personal-account";
import { PublicFrame } from "@/components/connect/public-frame";
import { FreeMemberShell } from "@/components/shell/free-member-shell";
import type { FreeRailId } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { optionalSession } from "@/server/page-session";
import { hasServing } from "@/server/serving-shifts";
import { HarvestLogo } from "@/components/brand/harvest-logo";

/**
 * The free app's frame, shared by the personal pages (Discover, /products, /courses, creator pages, course landing and lesson pages, and the account pages
 * in the free app's tabs). Signed in, desktop shows the member shell (the community shell's icon rail with the free app's tabs) and the page fills the width
 * with no top bar; signed out, a clean logo header with no sidebar. Phones keep the top pill and the bottom dock the caller passes (`phoneHeader`, `after`).
 * A page with its own top bar (a course landing's ministry bar) passes it as `pageHeader`: it stays on desktop beside the rail, and phones show the top pill.
 */
export function DiscoverFrame({ signedIn, tab, brand, phoneHeader, pageHeader, headerClassName, mainClassName, after, footer, footerClassName, notice = false, titleAligned = false, surfaceClassName, children, serves }: {
  /** Whether the sidebar lists Serving, when the page has read the shifts itself (Home); otherwise the frame asks. */ serves?: Promise<boolean>;
  /** Replaces the page's background and text colour (PublicFrame), for the Bible reader's reading themes. */ surfaceClassName?: string;
  signedIn: boolean; /** The page title sits level with the rail logo (signed-in desktop). */ titleAligned?: boolean; tab: FreeRailId; brand: string; phoneHeader?: React.ReactNode;
  /** The page's own top bar, kept on desktop (signed in or not); hidden on phones when there is a phone header. */ pageHeader?: React.ReactNode;
  headerClassName?: string; mainClassName?: string; after?: React.ReactNode; /** PublicFrame's footer row and notice, passed through. */ footer?: React.ReactNode; footerClassName?: string; notice?: boolean;
  children: React.ReactNode }) {
  const header = pageHeader
    ? <>{phoneHeader ? <div className="contents max-lg:hidden">{pageHeader}</div> : pageHeader}{phoneHeader}</>
    : <>
      {!signedIn && <p className="hidden items-center gap-2 text-base font-semibold lg:flex"><HarvestLogo className="size-6 text-foreground" />{brand}</p>}
      {phoneHeader}
    </>;
  const frame = <PublicFrame personal surfaceClassName={surfaceClassName} notice={notice} footer={footer} footerClassName={footerClassName} wide={signedIn} header={header} headerClassName={cn(headerClassName, signedIn && !pageHeader && "lg:hidden")}
    mainClassName={signedIn && titleAligned ? mainClassName?.replace("lg:py-16", "lg:pt-[1.875rem] lg:pb-16") : mainClassName} after={after}>{children}</PublicFrame>;
  // Serving is in the sidebar only for a person with a shift now or ahead. The page does not wait for that answer: the sidebar takes it when it comes.
  const listsServing = !signedIn || !freeCatalogEnabled() ? Promise.resolve(false)
    : serves ?? optionalSession().then((session) => session ? hasServing(session.user.id) : false).catch(() => false);
  return signedIn ? <PersonalAccount><FreeMemberShell tab={tab} gates={personalAppGates()} serves={listsServing}>{frame}</FreeMemberShell></PersonalAccount> : frame;
}
