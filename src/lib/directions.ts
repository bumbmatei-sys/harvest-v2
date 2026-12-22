/**
 * The link that starts directions in the maps app the person already uses. It carries the church's public pin (so the route ends at the right door) or
 * its name and address. The visitor's own position is never read or sent by us.
 */
export type Destination = { name: string; address: string; pin: { latitude: number; longitude: number } | null };
export type MapsPlatform = "android" | "apple" | "other";

/** The whole postal address: without the region and postal code, a town that shares its name would do. */
export const addressLine = (place: { address1: string; address2?: string | null; city: string; region?: string | null; postalCode?: string | null; country: string }) =>
  [place.address1, place.address2, place.city, place.region, place.postalCode, place.country].filter(Boolean).join(", ");

export function mapsPlatform(userAgent: string, touchPoints = 0): MapsPlatform {
  if (/android/i.test(userAgent)) return "android";
  // iPadOS says it is a Mac; a Mac has no touch screen.
  return /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1) ? "apple" : "other";
}

const point = ({ latitude, longitude }: NonNullable<Destination["pin"]>) => `${latitude},${longitude}`;
const words = ({ name, address }: Destination) => [name, address].filter(Boolean).join(", ");

/** Android: whichever maps app the phone opens `geo:` links with. */
export const geoLink = (to: Destination) => to.pin
  ? `geo:${point(to.pin)}?q=${point(to.pin)}(${encodeURIComponent(to.name.replace(/[()]/g, " "))})`
  : `geo:0,0?q=${encodeURIComponent(words(to))}`;

export const appleMapsLink = (to: Destination) => `https://maps.apple.com/?${new URLSearchParams(to.pin ? { daddr: point(to.pin), q: to.name } : { daddr: words(to) })}`;

export const googleMapsLink = (to: Destination) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: to.pin ? point(to.pin) : words(to) })}`;
