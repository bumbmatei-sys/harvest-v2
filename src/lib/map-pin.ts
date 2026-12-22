export type Pin = { latitude: number; longitude: number };

/** Typed coordinates as a pin, or null when either is missing, not a number or off the globe. A comma decimal is accepted. */
export function parsePin(latitude: string, longitude: string): Pin | null {
  const [lat, lng] = [latitude, longitude].map((text) => /^\s*-?\d+([.,]\d+)?\s*$/.test(text) ? Number(text.trim().replace(",", ".")) : Number.NaN);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { latitude: lat, longitude: lng } : null;
}
