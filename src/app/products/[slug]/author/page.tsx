import { AuthorByItem } from "@/components/catalog/author-page";

export const dynamic = "force-dynamic";
// Never indexed: whether a person is shown is their own choice and can be taken back.
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) { return <AuthorByItem slug={(await params).slug} kind="download" />; }
