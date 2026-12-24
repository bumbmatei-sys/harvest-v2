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
  // The offsets on either side of any clock change that day give the two instants the value can mean.
  const [first, second] = [-86_400_000, 86_400_000].map((shift) => wall - offset(wall + shift)).toSorted((a, b) => a - b) as [number, number];
  const reads = (instant: number) => toZonedInput(new Date(instant).toISOString(), timeZone) === value;
  // A time that comes twice is the first; one the clock skips moves forward by the length of the skip.
  return new Date(reads(first) ? first : second).toISOString();
}
