import { notFound } from "next/navigation";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { optionalSession } from "@/server/page-session";
import { BibleScreen } from "@/components/bible/bible-screen";
import { LanguagePicker } from "@/components/bible/version-picker";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page() {
  if (!bibleScreensEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  return <BibleScreen owner={session?.user.id ?? null}><LanguagePicker /></BibleScreen>;
}
