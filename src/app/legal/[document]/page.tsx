import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/legal/legal-page";
import { legalDocuments, legalIds, type LegalId } from "@/content/legal/documents";
import { legalPagesEnabled } from "@/lib/legal-mode";
import { supportEmail } from "@/lib/support";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ document: string }> };

/** The draft a request asks for; with the switch off there is none, by any address. */
async function asked({ params }: Props): Promise<LegalId> {
  const { document } = await params;
  if (!legalPagesEnabled() || !(legalIds as readonly string[]).includes(document)) notFound();
  return document as LegalId;
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: legalDocuments[await asked(props)].title, robots: { index: false, follow: false } };
}
export default async function Legal(props: Props) {
  return <LegalPage id={await asked(props)} contact={supportEmail()} />;
}
