import { redirect } from "next/navigation";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Appearance is a screen of the Settings pop-up; the old address opens it. */
export default async function Appearance() {
  await pageSession("personal");
  redirect("/account/profile?settings=appearance");
}
