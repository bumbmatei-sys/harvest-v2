/** Days and times of bookings as screens print them: a moment is read in a named zone, never in the server's. */
const parts = (iso: string | number, zone: string) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
/** "2027-01-05" of a moment in a zone. */
export const zoneDay = (iso: string | number, zone: string) => { const p = parts(iso, zone); return `${p.year}-${p.month}-${p.day}`; };
export const dayKeyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** A calendar day as a local Date (for the calendar), and the moment to print it in UTC. */
export const dayDate = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
export const dayPrint = (key: string) => new Date(`${key}T12:00:00Z`);
/** "America/New_York" as "New York". */
export const zoneCity = (zone: string) => zone.split("/").pop()!.replace(/_/g, " ");
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]?.toUpperCase() ?? "").join("");
export const ownZone = () => { try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };
/** The first and last day of the month a day is in. */
export const monthStart = (key: string) => `${key.slice(0, 8)}01`;
export const addMonths = (key: string, by: number) => { const [y, m] = key.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + by, 1)); return d.toISOString().slice(0, 10); };
/** A member who never chose a zone is kept as UTC: their first save takes the zone of the device they are on. */
export const chosenZone = (stored: string, own: string = ownZone()) => (stored && stored !== "UTC" ? stored : own);
