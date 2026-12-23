/** A datetime field's value in a named time zone (the ministry's), whatever zone the browser is in. */
export function toZonedInput(iso: string, timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** The instant that reads as `value` on the clock of `timeZone`; null when the value is not a date and time. */
export function fromZonedInput(value: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wall = Date.parse(`${value}:00Z`);
  if (Number.isNaN(wall)) return null;
  const offset = (instant: number) => Date.parse(`${toZonedInput(new Date(instant).toISOString(), timeZone)}:00Z`) - instant;
  // Twice: the first guess may sit on the other side of a clock change.
  const first = wall - offset(wall);
  return new Date(wall - offset(first)).toISOString();
}
