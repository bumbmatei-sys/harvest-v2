import { z } from "zod";
import { sanitizeDocContent, type DocContent } from "./docs";
import { formatMinor } from "./money";

// Product and course landing page ("Sales page"): limits, the owner input schema and pure helpers shared by the server, the editor and the tests.
export const landingLimits = { subtitle: 160, included: 12, includedItem: 120, aboutHeading: 120, aboutBody: 1500, faq: 12, question: 160, answer: 1000,
  ctaQuote: 280, ctaLabel: 40, review: 1000, priceMin: 100, priceMax: 10_000_000, bodyBytes: 65_536 } as const;
export const landingCurrencies = ["USD", "EUR", "GBP", "RON"] as const;
export type LandingCurrency = typeof landingCurrencies[number];
/** "People have it" below this is shown as "Fewer than 5" (the shared small-group rule). */
export const smallGroup = 5;

const plain = (value: string) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const line = (max: number) => z.string().trim().max(max).refine((value) => plain(value) && !/[\r\n]/.test(value));
const text = (max: number) => z.string().trim().max(max).refine(plain);
const iso = z.iso.datetime({ offset: true });

export const landingInput = z.object({
  version: z.number().int().min(0).max(2_147_483_646),
  subtitle: line(landingLimits.subtitle).default(""),
  body: z.unknown().nullable().default(null),
  included: z.array(line(landingLimits.includedItem).pipe(z.string().min(1))).max(landingLimits.included).default([]),
  aboutHeading: line(landingLimits.aboutHeading).default(""),
  aboutBody: text(landingLimits.aboutBody).default(""),
  aboutPhotoId: z.uuid().nullable().default(null),
  // "Look inside" pictures, in page order. Left out, the stored ones stay.
  sampleFileIds: z.array(z.uuid()).max(3).refine((list) => new Set(list).size === list.length).optional(),
  faq: z.array(z.object({ question: line(landingLimits.question).pipe(z.string().min(1)), answer: text(landingLimits.answer).pipe(z.string().min(1)) }).strict())
    .max(landingLimits.faq).default([]),
  ctaQuote: text(landingLimits.ctaQuote).default(""),
  ctaLabel: line(landingLimits.ctaLabel).default(""),
  price: z.object({ cents: z.number().int().min(landingLimits.priceMin).max(landingLimits.priceMax), currency: z.enum(landingCurrencies) }).strict().nullable().default(null),
  sale: z.object({ cents: z.number().int().min(1), startsAt: iso, endsAt: iso }).strict().nullable().default(null),
}).strict();
export type LandingInput = z.infer<typeof landingInput>;

/** Why a sale is refused, or null: it needs a price, a lower amount and an end after its start and in the future. */
export function saleProblem(input: Pick<LandingInput, "price" | "sale">, now: number): "needsPrice" | "notLower" | "endBeforeStart" | "ended" | null {
  if (!input.sale) return null;
  if (!input.price) return "needsPrice";
  if (input.sale.cents >= input.price.cents) return "notLower";
  const start = Date.parse(input.sale.startsAt), end = Date.parse(input.sale.endsAt);
  if (!(end > start)) return "endBeforeStart";
  if (end <= now) return "ended";
  return null;
}

/** The long sales text: the native blog article's block JSON, sanitised by the same Docs rules (no pictures, mentions or sub-pages here). */
export function landingBody(input: unknown): DocContent | null {
  if (input === null || input === undefined) return null;
  const clean = sanitizeDocContent(input);
  return new TextEncoder().encode(JSON.stringify(clean)).length > landingLimits.bodyBytes ? null : clean;
}

export type LandingPrice = { currency: LandingCurrency; cents: number; oldCents: number | null; saleEndsAt: string | null };
export function catalogCardPrice(price: LandingPrice | null, freeLabel = "Free") {
  return { price, paid: price !== null, priceLabel: price ? formatMoney(price.cents, price.currency) : freeLabel };
}
/** The same for anyone but the ministry's staff: while selling is closed it says only that there is a price, never the amount. */
export function openCardPrice(price: LandingPrice | null, freeLabel = "Free") {
  return { price: null, paid: price !== null, priceLabel: price ? "" : freeLabel };
}
export type LandingReview = { name: string; rating: number; body: string; updatedAt: string };
/**
 * The item's author when they have a public author page in the item's ministry (/creators/{tenantId}/authors/{id}, the same rule as that page), else null.
 * The ministry id is there only to build that link.
 */
export type LandingAuthor = { tenantId: string; id: string; name: string };
/** The line under the title: the author the ministry chose (with photo, line and their author page), else the creator with a public page. */
export type ShownAuthor = { name: string; line: string | null; photoSrc: string | null; /** Their author page. */ href: string };
/** What public.catalog_landing returns for a public item. */
export type PublicLanding = {
  slug: string; title: string; summary: string; kind: "course" | "download"; host: string; author: LandingAuthor | null; /** Set by the page when the ministry chose an author who is shown. */ shownAuthor?: ShownAuthor | null;
  subtitle: string; body: DocContent | null; included: string[];
  about: { heading: string; body: string; photo: boolean };
  faq: { question: string; answer: string }[]; cta: { quote: string; label: string };
  price: LandingPrice | null;
  stats: { people: number | null; modules: number; lessons: number; files: number };
  reviews: LandingReview[]; rating: { average: number | null; count: number; breakdown: Record<1 | 2 | 3 | 4 | 5, number> };
  viewer: { signedIn: boolean; canReview: boolean; review: { rating: number; body: string; hidden: boolean } | null };
};

/** The star bars under the reviews heading: 5 down to 1 with each count and its width against the largest count (the kit's scale); every width is 0 with no reviews. */
export function ratingBars(breakdown: PublicLanding["rating"]["breakdown"]) {
  const stars = [5, 4, 3, 2, 1] as const, max = Math.max(0, ...stars.map((star) => breakdown[star] ?? 0));
  return stars.map((star) => { const count = breakdown[star] ?? 0; return { stars: star, count, percent: max ? Math.round((count / max) * 100) : 0 }; });
}

/** A price in the viewer's locale ("$29", "€12.50", "49 lei"), whole amounts without decimals. */
export function formatMoney(cents: number, currency: string, locale = "en") {
  return formatMinor(cents, currency, locale, { minimumFractionDigits: cents % 100 === 0 ? 0 : 2 });
}
/** Major units typed by the owner ("29", "12.50") to cents, or null when it is not a valid amount. */
export function toCents(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed.replace(",", ".")) * 100);
}
/** The last day of a running sale as cards write it: day first, then the short month, in the display time zone ("12 Dec", "12 dec." in ro). */
export function saleEndDay(endsAt: string, locale = "en", timeZone = "UTC") {
  const parts = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).formatToParts(new Date(endsAt));
  return `${parts.find((part) => part.type === "day")?.value ?? ""} ${parts.find((part) => part.type === "month")?.value ?? ""}`.trim();
}
/**
 * The price a landing page shows, for the page itself and for every catalogue and shelf card: the current amount (the sale amount while a sale runs),
 * the struck-through original and the sale's last day, all in the item's currency. Null for a free item.
 */
export function displayPrice(price: LandingPrice | null | undefined, locale = "en", timeZone = "UTC") {
  if (!price) return null;
  return { price: formatMoney(price.cents, price.currency, locale), oldPrice: price.oldCents ? formatMoney(price.oldCents, price.currency, locale) : null,
    saleEndsAt: price.oldCents && price.saleEndsAt ? price.saleEndsAt : null, saleEnds: price.oldCents && price.saleEndsAt ? saleEndDay(price.saleEndsAt, locale, timeZone) : null };
}
export const centsToInput = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2));
