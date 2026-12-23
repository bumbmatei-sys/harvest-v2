import { z } from "zod";
import { denominations } from "./ministry-profile";

/** A person's opt-in minister profile (U06, PRD DIR-02). Coarse facts only: there is no field for a phone, email, address, pin or calendar. */
export const ministerRoles = ["pastor", "evangelist", "missionary", "teacher", "worship_leader", "musician", "speaker", "worker", "volunteer"] as const;
export const ministerVisibilities = ["hidden", "churches", "public"] as const;
export const ministerAvailabilities = ["available", "limited", "not_accepting"] as const;
export const ministerTerms = ["volunteer", "honorarium", "paid"] as const;
export const ministerLimits = { displayName: 80, skills: 12, skill: 40, languages: 10, about: 1000, experience: 1500, region: 60, denomination: 60 } as const;

/** ISO 639-1 codes offered for languages; names come from the browser. */
export const languageCodes = ("af am ar az be bg bn bs ca cs cy da de el en es et eu fa fi fil fr ga gl gu ha he hi hr ht hu hy id ig is it ja ka kk km kn ko ky lo lt lv mg mk ml mn mr ms mt my ne nl no " +
  "ny om or pa pl ps pt ro ru rw si sk sl sm sn so sq sr st sv sw ta te tg th ti tk tn to tr uk ur uz vi wo xh yi yo zh zu").split(" ");
/** ISO 3166-1 alpha-2 codes. */
export const countryCodes = ("AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET " +
  "FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ " +
  "NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW").split(" ");

const webEndings = "com|org|net|edu|gov|info|biz|church|ministries|faith|app|io|co|me|tv|ly|gg|link|site|online|blog|shop|xyz|ro|md|hu|bg|de|at|ch|fr|be|nl|es|pt|it|pl|cz|sk|uk|ie|us|ca|au|nz|br|mx|ar|za|ng|ke|gh|ug|in|ph|kr|jp|cn|ua|rs|hr|si|gr|se|no|dk|fi|eu";
const link = new RegExp(`(https?:|www\\.|[\\p{L}\\p{N}-]+\\.(${webEndings})(?![\\p{L}\\p{N}]))`, "iu");

/**
 * An email address, a phone number or a link inside free text: a listed profile publishes no contact details and nowhere to follow, whoever typed
 * them. Read after Unicode compatibility folding (full-width and styled characters), without invisible characters, with digits of any script.
 */
export function hasContact(text: string) {
  const plain = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return /[^\s@]+@[^\s@]+\.[^\s@]{2,}/u.test(plain) || /(\p{Nd}[ \t\u00a0().+·/\p{Pd}]{0,2}){9,}/u.test(plain) || link.test(plain);
}
const line = (max: number) => z.string().trim().min(1).max(max).refine(text => !/[\p{Cc}]/u.test(text));
const prose = (max: number) => z.string().trim().max(max);
const unique = <T extends z.ZodType>(item: T, max: number) => z.array(item).max(max).refine(items => new Set(items).size === items.length);

export const ministerProfileInput = z.strictObject({
  // Empty only for a hidden or paused profile that was emptied; listing needs a name.
  displayName: z.string().trim().max(ministerLimits.displayName).refine(text => !/[\p{Cc}]/u.test(text)),
  showPhoto: z.boolean(),
  roles: unique(z.enum(ministerRoles), ministerRoles.length),
  skills: unique(line(ministerLimits.skill), ministerLimits.skills),
  languages: unique(z.string().refine(code => languageCodes.includes(code)), ministerLimits.languages),
  about: prose(ministerLimits.about),
  experience: prose(ministerLimits.experience),
  country: z.string().refine(code => countryCodes.includes(code)).nullable(),
  region: line(ministerLimits.region).nullable(),
  // Optional, self-described, never preselected and never used for ranking: the same list churches choose from.
  denomination: z.enum(denominations).nullable().default(null),
  denominationOther: line(ministerLimits.denomination).nullable().default(null),
  travel: z.boolean(),
  online: z.boolean(),
  availability: z.enum(ministerAvailabilities),
  availableUntil: z.iso.date().nullable(),
  terms: unique(z.enum(ministerTerms), ministerTerms.length),
  visibility: z.enum(ministerVisibilities),
  paused: z.boolean(),
  adult: z.boolean(),
});
export type MinisterProfileInput = z.infer<typeof ministerProfileInput>;
export type MinisterProfile = Omit<MinisterProfileInput, "adult"> & { id: string; adult: boolean; suspended: boolean; updatedAt: string };

/** How far ahead availability may be confirmed; after that date it is no longer shown as current. */
export const availabilityDays = 365;
export const dayAfter = (today: string, days: number) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * What a profile still lacks before others may see it. Hiding and pausing always work: nothing is asked of a profile nobody sees, and it is
 * checked again when it is shown.
 */
export function listingProblems(input: MinisterProfileInput, today: string) {
  const problems: ("name" | "adult" | "roles" | "until" | "contact")[] = [];
  if (input.visibility === "hidden" || input.paused) return problems;
  if (!input.adult) problems.push("adult");
  if (input.roles.length === 0) problems.push("roles");
  if (!input.displayName.trim()) problems.push("name");
  if (input.availability !== "not_accepting" && (input.availableUntil === null || input.availableUntil < today || input.availableUntil > dayAfter(today, availabilityDays))) problems.push("until");
  if ([input.displayName, input.region ?? "", input.denominationOther ?? "", input.about, input.experience, ...input.skills].some(hasContact)) problems.push("contact");
  return problems;
}

export const blankMinisterProfile = (name: string): MinisterProfileInput => ({ displayName: hasContact(name) ? "" : name.slice(0, ministerLimits.displayName), showPhoto: false, roles: [], skills: [], languages: [],
  about: "", experience: "", country: null, region: null, denomination: null, denominationOther: null, travel: false, online: false, availability: "not_accepting", availableUntil: null, terms: [], visibility: "hidden", paused: false, adult: false });
