import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { helpEnabled } from "@/server/help";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import { getDb } from "@/db/client";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { communitiesEnabled } from "@/server/communities-mode";
import { discoverGateOpen } from "@/server/discover/gate";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { optionalSession } from "@/server/page-session";
import { totalsReportEnabled } from "@/server/platform/first-week";
import { staffRole } from "@/server/platform/staff";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { roleAllows } from "@/lib/staff-roles";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("PlatformHome"))("title")); }

// The way into the staff pages. Harvest staff only; everyone else gets the neutral 404. Each row follows its page's own rule (switch and role),
// and the page checks it again, so this list grants nothing.
export default async function PlatformHomePage() {
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  const role = await staffRole(getDb(), session.user.id).catch(() => null);
  if (!role) notFound();
  const t = await getTranslations("PlatformHome"), admin = roleAllows(role, "publish");
  const pages = [
    { id: "discover", open: discoverGateOpen() },
    { id: "communities", open: communitiesEnabled() },
    { id: "giving", open: linkInBioEnabled() },
    { id: "reading-plans", open: bibleScreensEnabled() },
    { id: "churches", open: admin && churchDirectoryListingEnabled() },
    { id: "directory", open: admin && ministerDirectoryEnabled() },
    { id: "totals", open: totalsReportEnabled() },
    { id: "help", open: helpEnabled() },
  ] as const;
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t("role")} openBadge={null}>
    <ItemGroup className="max-w-xl gap-2">
      {pages.filter((page) => page.open).map((page) => <Item key={page.id} variant="outline" asChild>
        <Link href={`/platform/${page.id}`} prefetch={false}>
          <ItemContent><ItemTitle>{t(`pages.${page.id}`)}</ItemTitle></ItemContent>
          <ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions>
        </Link>
      </Item>)}
    </ItemGroup>
  </StaffPageFrame>;
}
