import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { KindEditor } from "@/components/bookings/kind-editor";
import { loadBookings } from "../../load";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Booking"))("title") }; }

/** One meeting, or a new one (`new`). A member opens their own; owners and admins anybody's. */
export default async function BookingKindPage({ params }: { params: Promise<{ tenantId: string; kindId: string }> }) {
  const { tenantId, kindId } = await params;
  const found = await loadBookings(tenantId);
  if (!found) return <AccessState />;
  const kind = kindId === "new" ? null : found.overview.kinds.find((row) => row.id === kindId);
  if (kind === undefined || (kind && kind.hostUserId !== found.overview.me.userId && !found.overview.manageAll)) notFound();
  return <KindEditor key={kind?.id ?? "new"} tenantId={tenantId} kind={kind ?? null} overview={found.overview} />;
}
