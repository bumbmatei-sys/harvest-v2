import { z } from "zod";
import { denominations } from "./ministry-profile";
import { countryCodes, languageCodes, ministerRoles, type MinisterProfileInput } from "./minister-profile";

const text = z.string().trim().max(60).transform((value) => value || undefined).optional();
const flag = z.enum(["1"]).transform(() => true).optional();

/** Directory filters, as they arrive in a query string. Only facts a minister chose to write; there is no sort to choose and no score. */
export const ministerFilters = z.strictObject({
  name: text, skill: text, region: text,
  role: z.enum(ministerRoles).optional(),
  language: z.string().refine((code) => languageCodes.includes(code)).optional(),
  country: z.string().refine((code) => countryCodes.includes(code)).optional(),
  denomination: z.enum(denominations).optional(),
  travel: flag, online: flag, available: flag, shortlisted: flag,
  after: z.uuid().optional(), afterName: z.string().max(80).optional(),
}).refine((query) => (query.after === undefined) === (query.afterName === undefined));

export const ministerReportReasons = ["impersonation", "false_information", "inappropriate", "safety", "other"] as const;
export const ministerReportInput = z.strictObject({ reason: z.enum(ministerReportReasons), note: z.string().trim().max(500).default("") });

type Fields = "displayName" | "roles" | "skills" | "languages" | "about" | "experience" | "country" | "region" | "denomination" | "denominationOther" | "travel" | "online" | "terms";
export type MinisterListing = Pick<MinisterProfileInput, Fields> & {
  id: string; availability: MinisterProfileInput["availability"] | null; availableUntil: string | null; hasPhoto: boolean; shortlisted?: boolean;
};
