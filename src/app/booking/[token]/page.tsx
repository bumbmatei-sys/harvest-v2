import { getTranslations } from "next-intl/server";
import { BookingManage } from "@/components/bookings/booking-manage";
import { manageBooking } from "@/server/booking/public";
import { orNull } from "./load";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Booking"))("visitor.booking"), robots: { index: false, follow: false }, referrer: "no-referrer" as const }; }

/** The person's own booking, by the signed link. Opening it changes nothing; a button does. */
export default async function ManageBookingPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ moved?: string }> }) {
  const { token } = await params, { moved } = await searchParams;
  const view = await orNull((db) => manageBooking(db, token));
  return <main id="main-content" className="mx-auto min-h-dvh w-full max-w-md bg-[var(--hv-header)]"><BookingManage key={view?.manage ?? "none"} token={token} view={view} moved={moved === "1"} /></main>;
}
