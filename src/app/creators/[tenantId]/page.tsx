import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { TriangleAlert, Wheat } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { creatorTabs, creatorTypes, creatorView, type CreatorType } from "@/lib/creator-page";
import { publicCreatorPage } from "@/server/creator-page";
import { creatorLink } from "@/lib/site-address";
import { AccessError } from "@/server/permissions";
import { publicReadCharge } from "@/server/public-read-limit";
import { PublicFrame } from "@/components/connect/public-frame";
import { CreatorPage } from "@/components/creator/creator-page";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const typeOf = (raw: string | string[] | undefined): CreatorType | undefined => { const value = Array.isArray(raw) ? raw[0] : raw; return creatorTypes.find((type) => type === value); };
// One read serves the metadata and the page. A ministry with nothing public, an unknown address and a closed catalogue all answer the same 404.
const load = cache(async (tenant: string, type: CreatorType | undefined) => {
  try { return await publicCreatorPage(getDb(), tenant, type ? { type } : {}); } catch (error) {
    if (error instanceof AccessError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props) {
  const page = await load((await params).tenantId, typeOf((await searchParams).type));
  if (!page) return { robots: { index: false, follow: false } };
  const name = page.name ?? "", fields = page.profile?.fields ?? {}, description = typeof fields.description === "string" ? fields.description.slice(0, 200) : undefined;
  return { title: name, ...(description ? { description } : {}), referrer: "no-referrer" as const, robots: { index: false, follow: false },
    openGraph: { title: name, ...(description ? { description } : {}), type: "website" as const } };
}

export default async function CreatorsPage({ params, searchParams }: Props) {
  const { tenantId } = await params, type = typeOf((await searchParams).type);
  const limited = (await publicReadCharge(await headers(), "discover")).limited, t = await getTranslations("DiscoverScreens");
  const brand = (await getTranslations("Invitations"))("personalBrand"), connect = await getTranslations("Connect");
  const header = <>
    <p className="hidden items-center gap-2 text-base font-semibold lg:flex"><Wheat className="size-6 text-foreground" aria-hidden="true" />{brand}</p>
    <Badge variant="outline" lang="en" className="hidden lg:inline-flex">{connect("language")}</Badge>
  </>;
  const frame = { personal: true, notice: false, header, headerClassName: "max-lg:hidden", mainClassName: "pt-1 pb-10 lg:py-16" } as const;
  if (limited) return <PublicFrame {...frame}><h1 className="sr-only">{t("failedTitle")}</h1><EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} /></PublicFrame>;
  const page = await load(tenantId, type);
  if (!page) notFound();
  const view = creatorView(page), tabs = creatorTabs(page.counts, tenantId);
  return <PublicFrame {...frame}>
    <CreatorPage tenant={tenantId} link={creatorLink(tenantId)} view={view} tabs={tabs} active={type ?? "all"} items={JSON.parse(JSON.stringify(page.items))} next={page.next} />
  </PublicFrame>;
}
