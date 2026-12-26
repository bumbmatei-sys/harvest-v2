import { z } from "zod";
import { languageCodes } from "./language-codes";

/** What a church may say about getting in and taking part (0310). Only what it ticked is shown; nothing ticked says nothing. */
export const accessibilityOptions = ["step_free", "accessible_toilet", "hearing_support", "parking"] as const;
export const churchLanguages = z.enum(languageCodes as [string, ...string[]]);
const once = (items: unknown[]) => new Set(items).size === items.length;

const label = (length: number) => z.string().trim().min(1).max(length).refine(text => !/[\p{Cc}]/u.test(text));
const httpsUrl = z.url({ protocol: /^https$/ }).max(2048).refine(value => {
  const url = new URL(value);
  return !url.username && !url.password;
});
export const profileVisibility = z.enum(["public", "members", "staff"]);
function field<T extends z.ZodType>(value: T) {
  return z.strictObject({ value, visibility: profileVisibility.default("staff") }).nullable().optional();
}

export const profileImageField = z.enum(["logo", "cover"]);
/** One service: the day (1 Monday to 7 Sunday), the church's own local time and what it is called. */
export const serviceInput = z.strictObject({ day: z.number().int().min(1).max(7), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), name: label(80) });
export type Service = z.infer<typeof serviceInput>;

export const profileFields = z.strictObject({
  name: field(label(100)),
  description: field(z.string().trim().min(1).max(800)),
  logo: field(z.uuid()),
  cover: field(z.uuid()),
  tradition: field(label(100)),
  website: field(httpsUrl),
  email: field(z.email().max(254)),
  phone: field(label(40)),
  socialLinks: field(z.array(z.strictObject({ label: label(40), url: httpsUrl })).max(12)),
  serviceTimes: field(z.array(label(160)).max(20)),
  pastor: field(label(100)),
  languages: field(z.array(churchLanguages).min(1).max(10).refine(once)),
  accessibility: field(z.array(z.enum(accessibilityOptions)).min(1).max(accessibilityOptions.length).refine(once)),
});

/** Five decimals is about a metre: enough for a front door, and nothing finer is kept. */
const coordinate = (limit: number) => z.number().min(-limit).max(limit).transform(value => Math.round(value * 1e5) / 1e5);
/** A pin is a latitude and a longitude together, or neither. */
const pinsArePairs = (items: { latitude?: number | null; longitude?: number | null }[]) =>
  items.every(item => (item.latitude === undefined) === (item.longitude === undefined) && (item.latitude === null) === (item.longitude === null));

export const locationInput = z.strictObject({
  id: z.uuid().optional(),
  name: label(120),
  address1: label(180),
  address2: label(180).nullable().default(null),
  city: label(100),
  region: label(100).nullable().default(null),
  postalCode: label(32).nullable().default(null),
  country: label(100),
  serviceTimes: z.array(label(160)).max(20).default([]),
  // Left out keeps the stored services.
  services: z.array(serviceInput).max(20).optional(),
  primary: z.boolean(),
  visibility: profileVisibility.default("staff"),
  // Left out keeps the stored pin; null removes it.
  latitude: coordinate(90).nullable().optional(),
  longitude: coordinate(180).nullable().optional(),
  // The owner looked at the pin again after an address change.
  confirmPin: z.boolean().optional(),
  // Part of what a read returns, so a read can be saved back. The server decides it and ignores this.
  pinCheck: z.boolean().optional(),
});

export const saveMinistryProfileInput = z.strictObject({
  version: z.number().int().min(0).max(2_147_483_646),
  published: z.boolean().optional(),
  fields: profileFields.optional(),
  locations: z.array(locationInput).max(30).refine(items =>
    (items.length === 0 || items.filter(item => item.primary).length === 1) &&
    new Set(items.flatMap(item => item.id ?? [])).size === items.filter(item => item.id).length
  ).refine(pinsArePairs).optional(),
});

type Address = Pick<z.infer<typeof locationInput>, "address1" | "address2" | "city" | "region" | "postalCode" | "country">;
export function ministryMapsLink(address: Address) {
  const url = new URL("https://www.google.com/maps/search/");
  url.search = new URLSearchParams({ api: "1", query: [
    address.address1, address.address2, address.city, address.region, address.postalCode, address.country,
  ].filter(Boolean).join(", ") }).toString();
  return url.href;
}

export const denominations = ["Non-denominational", "Baptist", "Pentecostal", "Charismatic", "Evangelical", "Methodist",
  "Presbyterian", "Lutheran", "Anglican", "Reformed", "Adventist", "Orthodox", "Catholic", "Other"] as const;
export const ministryDetailsInput = z.strictObject({
  version: z.number().int().min(0).max(2147483646),
  details: z.strictObject({
    denomination: z.enum(denominations).nullish(),
    description: z.string().trim().min(1).max(800).nullish(),
    website: httpsUrl.nullish(),
    serviceTimes: z.array(label(160)).max(20).nullish(),
    email: z.strictObject({ value: z.email().max(254), showOnPublicPage: z.boolean().default(false) }).nullish(),
    phone: z.strictObject({ value: label(40), showOnPublicPage: z.boolean().default(false) }).nullish(),
    locations: z.array(locationInput.omit({ visibility: true })).max(30).refine(pinsArePairs).optional(),
  }),
});
