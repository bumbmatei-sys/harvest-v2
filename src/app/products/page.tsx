import { getTranslations } from "next-intl/server";
import { communitiesEnabled } from "@/server/communities-mode";
import { CatalogBrowsePage } from "@/components/discover/catalog-browse-page";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return communitiesEnabled() ? { title: (await getTranslations("DiscoverScreens"))("types.product") } : {};
}
export default function ProductsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CatalogBrowsePage kind="product" searchParams={props.searchParams} />;
}
