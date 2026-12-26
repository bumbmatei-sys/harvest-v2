import { bioLink } from "@/lib/site-address";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { isBrandTheme } from "@/lib/theme-registry";
import { getPublicBio } from "@/server/link-in-bio";
import { ministryModel } from "@/server/public-ministry";
import { publicGiveData } from "@/server/public-give";
import { GiveFlow } from "@/components/public-ministry/give-flow";

// The public give page: the ministry's own ways to give. No payment is taken, nothing is sent or stored. Same 404 for a missing or unpublished page.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  return { alternates: { canonical: `${bioLink(handle)}/give` }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function GiveFlowPage({ params }: Props) {
  const { handle } = await params, db = getDb();
  const view = await getPublicBio(db, handle);
  if (!view) notFound();
  const give = await publicGiveData(db, handle);
  const model = ministryModel(view, handle, { giveHref: null });
  const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
  const script = `(function(){var d=document.documentElement,s=${JSON.stringify(view.scheme)},m=s==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.brandTheme=${JSON.stringify(brand)};d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()`;
  return <><script dangerouslySetInnerHTML={{ __html: script }} /><GiveFlow model={model} give={give} reports={view.reports} /></>;
}
