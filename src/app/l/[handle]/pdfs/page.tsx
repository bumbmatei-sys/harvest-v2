import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { isBrandTheme } from "@/lib/theme-registry";
import { bioLink } from "@/lib/site-address";
import { getPublicBio, publicBioPdfs } from "@/server/link-in-bio";
import { PdfList } from "@/components/public-ministry/pdf-list";

// The public PDFs ("See all" on the page). An unpublished page answers the same 404 as an unknown one.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  return { alternates: { canonical: `${bioLink(handle)}/pdfs` }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function PdfListPage({ params }: Props) {
  const { handle } = await params, db = getDb();
  const view = await getPublicBio(db, handle);
  if (!view) notFound();
  const items = await publicBioPdfs(db, handle);
  const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
  const script = `(function(){var d=document.documentElement,s=${JSON.stringify(view.scheme)},m=s==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.brandTheme=${JSON.stringify(brand)};d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()`;
  return <><script dangerouslySetInnerHTML={{ __html: script }} /><PdfList handle={handle} name={view.name} link={`${bioLink(handle)}/pdfs`} files={items} /></>;
}
