/**
 * The one clock of Home, the Calendar and Tasks: the person's own convention (5:56 PM in the US, 17:56 in Germany) at the ministry's time.
 * Only the clock follows their region; day and month names stay in the app's language.
 */
export function formatClock(at: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(at);
}

/** The browser's first language tag ("de-DE"), or their saved language when the browser speaks another one; en-US when neither is usable. */
export function clockLocaleFrom(preference: string | null | undefined, acceptLanguage: string | null | undefined): string {
  const tags = (acceptLanguage ?? "").split(",").flatMap((part) => {
    const tag = part.split(";")[0]!.trim();
    if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag)) return [];
    try { return Intl.getCanonicalLocales(tag); } catch { return []; }
  });
  const wanted = preference?.trim().toLowerCase();
  if (!wanted) return tags[0] ?? "en-US";
  return tags.find((tag) => tag.toLowerCase() === wanted || tag.toLowerCase().startsWith(`${wanted}-`)) ?? wanted;
}
