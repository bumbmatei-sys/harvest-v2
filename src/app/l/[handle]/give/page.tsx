import { sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { handleProblem } from "@/lib/link-in-bio";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { givePageEnabled } from "@/server/give-page-mode";
import GivePage from "@/app/give/[slug]/page";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" } as const;

export default async function MinistryGive({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  if (!linkInBioEnabled() || !givePageEnabled() || handleProblem(handle)) notFound();
  const { rows: [row] } = await getDb().execute<{ slug: string | null }>(
    sql`select public.ministry_address(null,${handle}) as slug`);
  if (!row.slug) notFound();
  return GivePage({ params: Promise.resolve({ slug: row.slug }) });
}
