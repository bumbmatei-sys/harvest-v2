import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** Personal prayer left the personal app for launch (stays in communities); existing private rows remain in the database and data export. */
export default function MyPrayers() {
  redirect("/account/communities");
}
