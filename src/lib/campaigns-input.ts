import { z } from "zod";
import { campaignStructures, campaignTypes } from "./campaigns";

// What the project routes and forms accept. Apart from campaigns.ts so a page that only lists projects does not download the validation library.
const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);
const optionalDate = z.iso.date().nullish().transform((value) => value ?? null);

// Status and owner are server controlled. Unfinished drafts may omit location/dates.
export const campaignInput = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.enum(campaignTypes),
  description: optionalText(5000),
  mission: optionalText(5000),
  country: optionalText(100),
  cityRegion: optionalText(200),
  startDate: optionalDate,
  endDate: optionalDate,
  timeZone: optionalText(100).refine((value) => {
    if (value === null) return true;
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
  }),
  structure: z.enum(campaignStructures).nullable().optional().transform((value) => value ?? null),
}).strict().refine((value) => !value.startDate || !value.endDate || value.endDate >= value.startDate, { path: ["endDate"], message: "INVALID_DATE_RANGE" });
export type CampaignInput = z.input<typeof campaignInput>;
/** What "Edit project" changes. The place is one line, kept in `cityRegion`. */
export const campaignDetailsInput = z.strictObject({
  name: z.string().trim().min(1).max(200), description: optionalText(5000), place: optionalText(310), startDate: optionalDate, endDate: optionalDate,
  timeZone: optionalText(100).refine((value) => { if (value === null) return true; try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; } }),
  /** What the person had on screen when they started: a change saved in between is refused, not overwritten. */
  was: z.strictObject({ name: z.string(), description: z.string().nullable(), place: z.string().nullable(), startDate: z.string().nullable(), endDate: z.string().nullable(), timeZone: z.string().nullable() }).optional(),
}).refine((value) => !value.startDate || !value.endDate || value.endDate >= value.startDate, { path: ["endDate"], message: "INVALID_DATE_RANGE" });
export const campaignIdempotencyKey = z.string().min(1).max(200).regex(/^[A-Za-z0-9._:-]+$/);
export const campaignPage = z.coerce.number().int().min(1).max(10000).default(1);
