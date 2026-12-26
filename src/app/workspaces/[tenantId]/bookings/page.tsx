import { getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { BookingsScreen, type BookingsView } from "@/components/bookings/bookings-screen";
import { bioLink } from "@/lib/site-address";
import { uuidInput } from "@/lib/contact-input";
import { bookingMailOn } from "@/server/booking/mode";
import { loadBookings } from "./load";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Booking"))("title") }; }

export default async function BookingsPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ tab?: string; booking?: string }> }) {
  const { tenantId } = await params, { tab, booking } = await searchParams;
  const found = await loadBookings(tenantId, true);
  if (!found) return <AccessState />;
  const view: BookingsView = tab === "meetings" || tab === "times" ? tab : "booked";
  return <BookingsScreen key={booking ?? ""} mail={bookingMailOn()} zones={Intl.supportedValuesOf("timeZone")} openId={booking && uuidInput.safeParse(booking).success ? booking : null} tenantId={tenantId} view={view} overview={found.overview} coming={found.coming}
    shareLink={found.overview.publicPath ? bioLink(found.overview.publicPath.slice("/@".length)) : null} />;
}
