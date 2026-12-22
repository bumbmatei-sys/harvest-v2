import "server-only";
import { z } from "zod";
import { preferredLanguages } from "../i18n/locale";
import towns from "./map-cities.json";

/**
 * Where the pin screen opens for an address: the town from our own open list (GeoNames), else the country, else nowhere. The address is not sent to
 * anyone else and nothing is stored; no street is looked up.
 */
export type Place = { latitude: number; longitude: number; zoom: number };
type Town = [string, number, number];
const byCountry = towns as unknown as Record<string, Town[]>;

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const aliases: Record<string, string> = { usa: "US", "united states of america": "US", uk: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB", turkey: "TR", "czech republic": "CZ" };

const names = new Map<string, Map<string, string>>();
function countryCode(country: string, locale: string): string | undefined {
  const wanted = plain(country);
  if (byCountry[wanted.toUpperCase()]) return wanted.toUpperCase();
  for (const language of [locale, "en"]) {
    let known = names.get(language);
    if (!known) {
      const display = new Intl.DisplayNames([language], { type: "region" });
      names.set(language, known = new Map(Object.keys(byCountry).map((code) => [plain(display.of(code) ?? code), code])));
    }
    const code = known.get(wanted);
    if (code) return code;
  }
  return aliases[wanted];
}

// Only the app's own languages: each one read is kept, so the address must not choose how many there are.
const language = z.enum(preferredLanguages).catch("en");
const input = z.object({ city: z.string().max(100), country: z.string().max(100), locale: z.string().max(20).default("en").transform((value) => language.parse(value.split("-")[0])) });

export function placeFor(raw: unknown): Place | null {
  const { city, country, locale } = input.parse(raw);
  const list = byCountry[countryCode(country, locale) ?? ""];
  if (!list) return null;
  const wanted = plain(city), town = list.find(([name]) => plain(name) === wanted);
  return town ? { latitude: town[1], longitude: town[2], zoom: 14 } : { latitude: list[0][1], longitude: list[0][2], zoom: 5 };
}
