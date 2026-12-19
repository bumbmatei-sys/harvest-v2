import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { forumContext } from "@/server/community-forum";
import { pageSession } from "@/server/page-session";
import { CommunityShelfPage } from "@/components/communities/community-shelf-page";
import { ProductsScreen } from "@/components/communities/phone/products";

type Props = { params: Promise<{ slug: string }> };

// Phones (founder mockup): Courses and Downloads together with search and type chips; the product and manage sheets open from the phone chrome. Desktop keeps the C16 shelf.
export default async function ProductsPage({ params }: Props) {
  const { slug } = await params;
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), ctx = await forumContext(getDb(), session.user.id, slug);
  return <>
    {ctx && <div className="lg:hidden"><ProductsScreen name={ctx.name} /></div>}
    <div className="max-lg:hidden"><CommunityShelfPage slug={slug} kind="download" /></div>
  </>;
}
