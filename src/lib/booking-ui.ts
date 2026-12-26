import type { BookingKind, PublicHost, VideoProvider } from "./booking";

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
/** The members and meetings a booking block shows: the chosen ones (none chosen: all), and nobody without one. */
export const shownHosts = <H extends { kinds: { id: string }[] }>(hosts: readonly H[], chosen: readonly string[]): H[] =>
  hosts.map((host) => ({ ...host, kinds: host.kinds.filter((kind) => !chosen.length || chosen.includes(kind.id)) })).filter((host) => host.kinds.length > 0);
/** The meetings that are on, by member, as the page builder lists and previews them. */
export function bookingHosts(kinds: readonly BookingKind[]): PublicHost[] {
  const hosts = new Map<string, PublicHost>();
  for (const kind of kinds.filter((entry) => entry.active)) {
    const host = hosts.get(kind.hostUserId) ?? { name: kind.hostName, initials: initials(kind.hostName), photo: null, timeZone: "UTC", nextFree: null, kinds: [] };
    host.kinds.push({ id: kind.id, name: kind.name, minutes: kind.minutes, place: kind.place, address: kind.address });
    hosts.set(kind.hostUserId, host);
  }
  return [...hosts.values()];
}
/** "10:00 to 10:30 AM" as drawn: the half of the day is said once when both share it. */
export function hourSpan(from: string, to: string): { from: string; to: string } {
  const half = /\s?[AP]\.?M\.?$/i, a = from.match(half)?.[0], b = to.match(half)?.[0];
  return { from: a && a === b ? from.replace(half, "") : from, to };
}
/** The video app a link belongs to; null while it is not a link yet. */
export function videoProviderOf(link: string): VideoProvider | null {
  try {
    const { hostname } = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`);
    if (!hostname.includes(".")) return null;
    return hostname === "meet.google.com" ? "google_meet" : hostname === "zoom.us" || hostname.endsWith(".zoom.us") ? "zoom" : "other";
  } catch { return null; }
}
