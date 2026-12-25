import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getMyResource } from "@/server/my-resources";
import { pageSession } from "@/server/page-session";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ResourceDetail, ResourceDetailHeader } from "@/components/library/resource-detail";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
const uuid = z.uuid(), slugInput = z.string().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/);

/** One Library resource full screen (Harvest Mobile FA-7): only the person's own (`getMyResource`); anything else is not found. No dock on phones. */
export default async function MyResourcePage({ params, searchParams }: { params: Promise<{ slug: string; fileId: string }>; searchParams: Promise<{ lesson?: string | string[] }> }) {
  if (!freeCatalogEnabled()) notFound();
  const [{ slug, fileId }, { lesson }] = await Promise.all([params, searchParams]);
  if (!slugInput.safeParse(slug).success || !uuid.safeParse(fileId).success || (lesson !== undefined && !uuid.safeParse(lesson).success)) notFound();
  const session = await pageSession("personal"), t = await getTranslations("Library");
  const resource = await getMyResource(getDb(), session.user.id, { slug, fileId, lessonId: typeof lesson === "string" ? lesson : null });
  if (!resource) notFound();
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<ResourceDetailHeader resource={resource} />}
    headerClassName="max-lg:border-b-0 max-lg:[&>div]:p-0" mainClassName="pt-2 pb-10 lg:py-16">
    <div className="mx-auto w-full space-y-4 lg:max-w-3xl">
      <Button asChild variant="ghost" className="-ms-3 min-h-11 max-lg:hidden"><Link href="/account/resources" prefetch={false}><ArrowLeft aria-hidden="true" />{t("resourcesTitle")}</Link></Button>
      <ResourceDetail resource={resource} user={session.user.id} />
    </div>
  </DiscoverFrame>;
}
