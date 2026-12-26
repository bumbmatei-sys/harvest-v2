/**
 * Typed service lines beside planned services (orchestrator decision, 24 Dec 2026): a planned service replaces only the typed lines of its own weekday. A line for another
 * day ("Wednesday prayer 7pm") stays, and so does a line whose day cannot be read. One rule for the public page, the church page and Settings.
 */
const days = ["mon(?:day)?", "tue(?:s|sday)?", "wed(?:s|nesday)?", "thu(?:r|rs|rsday)?", "fri(?:day)?", "sat(?:urday)?", "sun(?:day)?"];
const patterns = days.map((day) => new RegExp(`\\b${day}s?\\b`, "i"));

/** The weekdays a typed line names, 1 Monday to 7 Sunday. */
export const typedDays = (line: string) => patterns.flatMap((pattern, index) => pattern.test(line) ? [index + 1] : []);

/** The typed lines that still say something the planned services do not: every line that names no day, or names a day with no planned service. */
export function keptLines(lines: readonly string[], planned: readonly { day: number }[]): string[] {
  if (planned.length === 0) return [...lines];
  const taken = new Set(planned.map((service) => service.day));
  return lines.filter((line) => { const named = typedDays(line); return named.length === 0 || named.some((day) => !taken.has(day)); });
}
