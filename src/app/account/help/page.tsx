import { redirect } from "next/navigation";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** There is one Help, in the Settings pop-up; this address (saved links, old mail) opens it over the profile, as the other old settings addresses do. */
export default async function Help() {
  await pageSession("personal");
  redirect("/account/profile?settings=help");
}
