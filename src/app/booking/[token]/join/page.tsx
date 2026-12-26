import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { bookingJoin } from "@/server/booking/public";
import { orNull } from "../load";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Booking"))("visitor.joinTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" as const }; }

/** Names the video site first; only the person's own press leads there, and the link is never in the page. */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, t = await getTranslations("Booking.visitor");
  const site = await orNull(async (db) => (await bookingJoin(db, token)).site);
  return <main id="main-content" className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 p-4 text-center">
    {site ? <>
      <h1 className="text-2xl font-semibold tracking-tight">{t("joinTitle")}</h1>
      <p className="text-muted-foreground break-all">{t("joinSite", { site })}</p>
      <form method="post" action={`/api/public/booking/${token}/join`} className="w-full"><Button type="submit" className="h-12 w-full rounded-full">{t("joinGo", { site })}</Button></form>
    </> : <h1 className="text-xl font-semibold">{t("notAvailable")}</h1>}
  </main>;
}
