import { MinistryItemPage, ministryItemMetadata, type MinistryItemProps } from "@/components/discover/ministry-item-page";

// Resolved per request through the published-only definer: unpublishing, hiding or archiving takes effect at once.
export const dynamic = "force-dynamic";
export async function generateMetadata(props: MinistryItemProps) { return ministryItemMetadata(props, "download"); }
export default function MinistryProductPage(props: MinistryItemProps) { return MinistryItemPage(props, "download"); }
