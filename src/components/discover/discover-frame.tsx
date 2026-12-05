import { Wheat } from "lucide-react";
import { PublicFrame } from "@/components/connect/public-frame";
import { FreeMemberShell } from "@/components/shell/free-member-shell";
import type { FreeTabId } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * The frame of the personal Discover pages (/discover, /products, /courses, creator pages). Signed in, desktop shows the member shell (the community shell's icon
 * rail with the free app's tabs) and the page fills the width with no top bar; signed out, a clean logo header with no sidebar. Phones keep the top pill and the
 * bottom dock the caller passes (`phoneHeader`, `after`).
 */
export function DiscoverFrame({ signedIn, tab, brand, phoneHeader, headerClassName, mainClassName, after, children }: { signedIn: boolean; tab: FreeTabId; brand: string; phoneHeader?: React.ReactNode;
  headerClassName?: string; mainClassName?: string; after?: React.ReactNode; children: React.ReactNode }) {
  const header = <>
    {!signedIn && <p className="hidden items-center gap-2 text-base font-semibold lg:flex"><Wheat className="size-6 text-foreground" aria-hidden="true" />{brand}</p>}
    {phoneHeader}
  </>;
  const frame = <PublicFrame personal notice={false} wide={signedIn} header={header} headerClassName={cn(headerClassName, signedIn && "lg:hidden")} mainClassName={mainClassName} after={after}>{children}</PublicFrame>;
  return signedIn ? <FreeMemberShell tab={tab}>{frame}</FreeMemberShell> : frame;
}
