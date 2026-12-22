/** When a chat row's last message was, in the viewer's own time zone: a time today, "Yesterday", or an earlier date. */
export type ChatStamp = "time" | "yesterday" | "date";
const dayIn = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
export function chatStamp(at: string, now: Date, timeZone: string): ChatStamp {
  const day = dayIn(new Date(at), timeZone), today = dayIn(now, timeZone);
  if (day === today) return "time";
  // The calendar day before today (noon UTC of that date minus a day never crosses into another date).
  const before = new Date(`${today}T12:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  return day === before.toISOString().slice(0, 10) ? "yesterday" : "date";
}
