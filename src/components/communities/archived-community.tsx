import Link from "next/link";
import { Archive } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { RestoreButton } from "@/components/communities/archive-community";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/** The setup page of an archived community: what it is now, Bring back for an owner, and the way in to read it. */
export async function ArchivedCommunity({ tenantId, community, owner }: { tenantId: string; community: { id: string; name: string; slug: string }; owner: boolean }) {
  const t = await getTranslations("CommunityArchive");
  return <div className="p-4 lg:p-6" data-community-archived-setup="">
    <h1 className="sr-only">{community.name}</h1>
    <EmptyState icon={Archive} headingLevel={2} solid className="shadow-soft max-lg:border max-lg:bg-card" title={t("archivedTitle", { name: community.name })} action={<div className="flex flex-wrap justify-center gap-2">
      {owner && <RestoreButton tenantId={tenantId} community={community} />}
      <Button asChild variant="outline" data-round="" className="min-h-11 rounded-full"><Link href={`/communities/${community.slug}/forum`} prefetch={false}>{t("open")}</Link></Button>
    </div>} />
  </div>;
}
