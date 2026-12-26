import { notFound, redirect } from "next/navigation";
import { pageSession } from "@/server/page-session";
import { eventsEnabled } from "@/server/events-mode";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const tools = ["bible", "library", "learning", "notes", "saved", "events", "serving", "prayer", "churches", "communities", "calendar", "connect"] as const;

/** A personal tool's old place in Settings: calendar sync for the calendar, otherwise Settings itself (no tool has settings of its own yet). */
export default async function ApplicationSettings({ params }: { params: Promise<{ tool: string }> }) {
  await pageSession("personal");
  const { tool } = await params, known = tools.find((item) => item === tool);
  if (!known) notFound();
  redirect(known === "calendar" && eventsEnabled() ? "/account/profile?settings=calendar" : "/account/preferences");
}
