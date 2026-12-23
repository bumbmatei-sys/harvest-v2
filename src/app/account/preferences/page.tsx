import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The free app's Settings is the Settings pop-up (founder, 22 Dec 2026: the same as the ministry's). The old address opens it over Home. */
export default function Preferences() {
  redirect("/account/welcome?settings=home");
}
