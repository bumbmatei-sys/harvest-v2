import { serviceReady, type ServiceDraft } from "@/lib/church-services";
import { locationInput, saveMinistryProfileInput, type profileVisibility } from "@/lib/ministry-profile";
import type { z } from "zod";

/** The ministry page editor's model (Ministry > Ministry page): the staff read of `readMinistryProfile`, a draft the screen edits, and the one save body. */
export type Visibility = z.infer<typeof profileVisibility>;
export const visibilities = ["public", "members", "staff"] as const satisfies readonly Visibility[];
export const textFields = ["name", "tradition", "description", "website", "email", "phone", "pastor"] as const;
export type TextField = (typeof textFields)[number];
export const imageFields = ["logo", "cover"] as const;
export type ImageField = (typeof imageFields)[number];
export const ministryPageLimits = { socialLinks: 12, serviceTimes: 20, locations: 30, name: 100, tradition: 100, description: 800, website: 2048, email: 254, phone: 40,
  linkLabel: 40, serviceTime: 160, pastor: 100, locationName: 120, address: 180, city: 100, region: 100, postalCode: 32, country: 100 } as const;

export type MinistryLocation = {
  id: string; name: string; address1: string; address2: string | null; city: string; region: string | null; postalCode: string | null; country: string;
  serviceTimes: string[]; services?: { day: number; time: string; name: string }[]; primary: boolean; visibility?: Visibility; mapsHref: string; latitude?: number | null; longitude?: number | null; pinCheck?: boolean;
};
type Setting = { value: unknown; visibility: Visibility };
/** What GET /api/workspaces/{t}/profile returns to an owner or admin. `fields` holds image links for the logo and cover; `settings` the stored values. */
export type MinistryPageRead = { /** The ministry's own name as it was when this was read (staff). */ ministryName?: string; version: number; published: boolean; fields: Record<string, unknown>; settings: Record<string, Setting>; locations: MinistryLocation[] };

export type LocationDraft = Omit<MinistryLocation, "id" | "mapsHref" | "visibility" | "address2" | "region" | "postalCode" | "latitude" | "longitude" | "pinCheck" | "services"> & {
  services: ServiceDraft[];
  key: string; id?: string; address2: string; region: string; postalCode: string; visibility: Visibility; latitude: number | null; longitude: number | null; pinCheck: boolean; confirmPin?: boolean;
};
export type MinistryPageDraft = {
  published: boolean;
  text: Record<TextField, { value: string; visibility: Visibility }>;
  images: Record<ImageField, { value: string | null; visibility: Visibility }>;
  socialLinks: { items: { key: string; label: string; url: string }[]; visibility: Visibility };
  serviceTimes: { items: { key: string; value: string }[]; visibility: Visibility };
  /** Ticked facts (0310): what is ticked is shown; there is no separate switch. */
  languages: string[];
  accessibility: string[];
  locations: LocationDraft[];
};

let counter = 0;
/** A stable React key for a row that has no id yet. */
export const draftKey = () => `row-${++counter}`;

const setting = (read: MinistryPageRead, field: string) => read.settings[field];
const text = (value: unknown) => typeof value === "string" ? value : "";
// The page name defaults to Public: publishing needs a public name. Everything else starts as Staff, as on the server.
const defaultVisibility = (field: string): Visibility => field === "name" ? "public" : "staff";

const ticked = (value: unknown) => Array.isArray(value) ? value as string[] : [];

export function toDraft(read: MinistryPageRead): MinistryPageDraft {
  const vis = (field: string) => setting(read, field)?.visibility ?? defaultVisibility(field);
  const links = setting(read, "socialLinks")?.value, times = setting(read, "serviceTimes")?.value;
  return {
    published: read.published,
    text: Object.fromEntries(textFields.map((field) => [field, { value: text(setting(read, field)?.value), visibility: vis(field) }])) as MinistryPageDraft["text"],
    images: Object.fromEntries(imageFields.map((field) => [field, { value: text(setting(read, field)?.value) || null, visibility: vis(field) }])) as MinistryPageDraft["images"],
    socialLinks: { visibility: vis("socialLinks"), items: (Array.isArray(links) ? links as { label: string; url: string }[] : []).map((link) => ({ key: draftKey(), label: link.label, url: link.url })) },
    serviceTimes: { visibility: vis("serviceTimes"), items: (Array.isArray(times) ? times as string[] : []).map((value) => ({ key: draftKey(), value })) },
    languages: ticked(setting(read, "languages")?.value),
    accessibility: ticked(setting(read, "accessibility")?.value),
    locations: read.locations.map(fromLocation),
  };
}

export function fromLocation(location: MinistryLocation): LocationDraft {
  return { key: location.id, id: location.id, name: location.name, address1: location.address1, address2: location.address2 ?? "", city: location.city, region: location.region ?? "",
    postalCode: location.postalCode ?? "", country: location.country, serviceTimes: location.serviceTimes, services: (location.services ?? []).map((service) => ({ key: draftKey(), ...service })), primary: location.primary, visibility: location.visibility ?? "staff", latitude: location.latitude ?? null, longitude: location.longitude ?? null, pinCheck: location.pinCheck ?? false };
}
export const blankLocation = (primary: boolean): LocationDraft => ({ key: draftKey(), name: "", address1: "", address2: "", city: "", region: "", postalCode: "", country: "",
  serviceTimes: [], services: [], primary, visibility: "staff", latitude: null, longitude: null, pinCheck: false });

const orNull = (value: string) => value.trim() ? value.trim() : null;
/** `withPin` false leaves the coordinates out, which keeps the stored pin: only the owner sends them. */
export function locationBody(location: LocationDraft, withPin = true) {
  return { ...(withPin ? { latitude: location.latitude, longitude: location.longitude, ...(location.confirmPin ? { confirmPin: true } : {}) } : {}), ...(location.id ? { id: location.id } : {}), name: location.name.trim(), address1: location.address1.trim(), address2: orNull(location.address2), city: location.city.trim(),
    region: orNull(location.region), postalCode: orNull(location.postalCode), country: location.country.trim(), serviceTimes: location.serviceTimes.map((time) => time.trim()).filter(Boolean),
    services: location.services.filter(serviceReady).map(({ day, time, name }) => ({ day, time, name: name.trim() })),
    primary: location.primary, visibility: location.visibility };
}

/** Contact fields only an owner may make public; the server refuses a non-owner who sends one as public, even unchanged. */
const ownerPublicFields: readonly TextField[] = ["email", "phone"];

/**
 * The whole page as one PUT body (the server keeps one version for the profile and its locations). An empty field is cleared (`null`). For a viewer
 * who is not the owner, pass `unchanged` (the loaded page): an email or phone equal to it is left out (a missing key keeps the stored value), so an
 * admin can save the page while the owner's contact details are public. Clearing one is still sent (`null`), which the server allows.
 */
export function saveBody(draft: MinistryPageDraft, version: number, unchanged?: MinistryPageDraft) {
  const fields: Record<string, { value: unknown; visibility: Visibility } | null> = {};
  for (const field of textFields) {
    const { value, visibility } = draft.text[field], before = unchanged?.text[field];
    if (before && ownerPublicFields.includes(field) && value.trim() === before.value.trim() && visibility === before.visibility) continue;
    fields[field] = value.trim() ? { value: value.trim(), visibility } : null;
  }
  for (const field of imageFields) { const { value, visibility } = draft.images[field]; fields[field] = value ? { value, visibility } : null; }
  const links = draft.socialLinks.items.filter((link) => link.label.trim() || link.url.trim()).map((link) => ({ label: link.label.trim(), url: link.url.trim() }));
  fields.socialLinks = links.length ? { value: links, visibility: draft.socialLinks.visibility } : null;
  const times = draft.serviceTimes.items.map((time) => time.value.trim()).filter(Boolean);
  fields.serviceTimes = times.length ? { value: times, visibility: draft.serviceTimes.visibility } : null;
  fields.languages = draft.languages.length ? { value: draft.languages, visibility: "public" } : null;
  fields.accessibility = draft.accessibility.length ? { value: draft.accessibility, visibility: "public" } : null;
  return { version, published: draft.published, fields, locations: draft.locations.map((location) => locationBody(location, !unchanged)) };
}

/** An address the server's https rule can check without throwing. */
const httpsAddress = (value: string) => URL.canParse(value) && new URL(value).protocol === "https:";

/** Where a problem shows: a text field ("website"), a list row ("socialLinks.2.url"), "name.public" (publishing needs a public name) or "locations". */
export type PageIssue = { at: string; kind: "invalid" | "required" | "publicName" };
export function pageIssues(draft: MinistryPageDraft, version: number): PageIssue[] {
  const issues: PageIssue[] = [];
  if (draft.published && (!draft.text.name.value.trim() || draft.text.name.visibility !== "public")) issues.push({ at: "name", kind: "publicName" });
  draft.socialLinks.items.forEach((link, index) => {
    if (!link.label.trim() && !link.url.trim()) return;
    if (!link.label.trim()) issues.push({ at: `socialLinks.${index}.label`, kind: "required" });
    if (!link.url.trim()) issues.push({ at: `socialLinks.${index}.url`, kind: "required" });
  });
  // The server's https rule runs `new URL()` in a refinement that also runs after the format check fails, so an address that does not parse is
  // reported here and replaced by a placeholder before the schema checks the rest (a half-typed address must not throw).
  const body = saveBody(draft, version), placeholder = "https://example.invalid/";
  const website = body.fields.website?.value;
  if (typeof website === "string" && !httpsAddress(website)) { issues.push({ at: "website", kind: "invalid" }); body.fields.website = { ...body.fields.website!, value: placeholder }; }
  draft.socialLinks.items.forEach((link, index) => {
    if (link.url.trim() && !httpsAddress(link.url.trim())) issues.push({ at: `socialLinks.${index}.url`, kind: "invalid" });
  });
  if (body.fields.socialLinks) body.fields.socialLinks = { ...body.fields.socialLinks, value: (body.fields.socialLinks.value as { label: string; url: string }[]).map((link) => ({ ...link, url: httpsAddress(link.url) ? link.url : placeholder })) };
  const parsed = saveMinistryProfileInput.safeParse(body);
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const [root, field, , index, part] = issue.path.map(String);
    const at = root === "fields" ? (index !== undefined && field === "socialLinks" ? `socialLinks.${index}.${part ?? "url"}` : field === "serviceTimes" && index !== undefined ? `serviceTimes.${index}` : field) : root;
    if (!issues.some((known) => known.at === at)) issues.push({ at, kind: "invalid" });
  }
  // A service typed only in part is unfinished: its location keeps what is stored until it is whole or removed, so a cleared name never deletes it.
  if (draft.locations.some((location) => !location.services.every(serviceReady)) && !issues.some((issue) => issue.at === "locations")) issues.push({ at: "locations", kind: "required" });
  return issues;
}

/** A location's problems by field (the dialog's own check, with the server's rules). */
export function locationIssues(location: LocationDraft): Partial<Record<keyof LocationDraft, "required" | "invalid">> {
  const parsed = locationInput.safeParse(locationBody(location));
  const unfinished = !location.services.every(serviceReady);
  if (parsed.success && !unfinished) return {};
  const out: Partial<Record<keyof LocationDraft, "required" | "invalid">> = unfinished ? { services: "required" } : {};
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const key = String(issue.path[0]) as keyof LocationDraft;
    out[key] ??= typeof location[key] === "string" && !(location[key] as string).trim() ? "required" : "invalid";
  }
  return out;
}

/** One address line for a row or the preview. */
export const addressLine = (location: Pick<LocationDraft, "address1" | "address2" | "city" | "region" | "postalCode" | "country">) =>
  [location.address1, location.address2, [location.postalCode, location.city].filter(Boolean).join(" "), location.region, location.country].map((part) => part.trim()).filter(Boolean).join(", ");

const addressKeys = ["address1", "address2", "city", "region", "postalCode", "country"] as const;
/** A change to a location in the draft. A new address under an existing pin marks it for the owner to check, as the server will. */
export function changedLocation(location: LocationDraft, change: Partial<LocationDraft>): LocationDraft {
  const next = { ...location, ...change };
  return location.latitude !== null && addressKeys.some((key) => next[key] !== location[key]) ? { ...next, pinCheck: true, confirmPin: false } : next;
}
/** The draft fields a saved pin sets: placing, moving or keeping it confirms it. */
export const pinChange = (pin: { latitude: number; longitude: number } | null): Partial<LocationDraft> =>
  ({ latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null, pinCheck: false, confirmPin: pin !== null });
/** The row's one-word state. */
export const pinState = (location: LocationDraft) => location.latitude === null ? "none" : location.pinCheck ? "check" : "placed";

/** Makes `key` the one primary location. */
export const withPrimary = (locations: LocationDraft[], key: string) => locations.map((location) => ({ ...location, primary: location.key === key }));
/** Removing the primary location hands primary to the first one left. */
export function withoutLocation(locations: LocationDraft[], key: string) {
  const rest = locations.filter((location) => location.key !== key);
  return rest.length && !rest.some((location) => location.primary) ? withPrimary(rest, rest[0].key) : rest;
}

/**
 * Who edits the ministry page (nav entry and page): owners and admins, the profile API's own rule. `members:write` is the owner/admin permission
 * that no collaborator grant reaches (access-areas maps it to owner_admin), unlike `settings:write`, which a Settings grant would open while the
 * server still refuses.
 */
export const ministryPageManage = "members:write" as const;

/** Whether a save changed the ministry's picture, so the headers and switchers drawn by the server are asked again. */
export const logoChanged = (before: MinistryPageRead, after: MinistryPageRead) => before.settings?.logo?.value !== after.settings?.logo?.value;
