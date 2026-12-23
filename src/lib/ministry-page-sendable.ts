import { fromLocation, locationIssues, pageIssues, toDraft, withPrimary, type LocationDraft, type MinistryPageDraft, type MinistryPageRead } from "./ministry-page";

/**
 * Holds back the unfinished locations one by one: a stored one keeps its stored words (who can see it and whether it is primary stay as on screen), a new one is
 * left out, and every other location (a removed one above all) goes as it is on screen. `only` limits this to one location.
 */
export function holdBackLocations(locations: LocationDraft[], read: MinistryPageRead, only?: string): LocationDraft[] {
  const next = locations.flatMap((location) => {
    if ((only && location.key !== only) || Object.keys(locationIssues(location)).length === 0) return [location];
    const stored = read.locations.find((item) => item.id === location.id);
    return stored ? [{ ...fromLocation(stored), key: location.key, primary: location.primary, visibility: location.visibility }] : [];
  });
  // There is always exactly one primary: if the one on screen was left out, the stored primary (else the first) stands in.
  if (next.length === 0 || next.some((location) => location.primary)) return next;
  const stored = next.find((location) => read.locations.some((item) => item.primary && item.id === location.id));
  return withPrimary(next, (stored ?? next[0]).key);
}

/**
 * What may be saved while part of the page is unfinished: every unfinished value keeps what is stored, and everything else (who can see it above all) goes
 * as it is on screen. So turning a part private works with a half-typed address beside it.
 */
export function sendableDraft(draft: MinistryPageDraft, read: MinistryPageRead): MinistryPageDraft {
  const issues = pageIssues(draft, read.version);
  if (issues.length === 0) return draft;
  const stored = toDraft(read), has = (root: string) => issues.some((issue) => issue.at === root || issue.at.startsWith(`${root}.`));
  const next: MinistryPageDraft = { ...draft, text: { ...draft.text } };
  for (const field of Object.keys(draft.text) as (keyof MinistryPageDraft["text"])[]) if (has(field)) next.text[field] = { value: stored.text[field].value, visibility: draft.text[field].visibility };
  // One unfinished link or service time holds back the whole list's words, never its visibility.
  if (has("socialLinks")) next.socialLinks = { items: stored.socialLinks.items, visibility: draft.socialLinks.visibility };
  if (has("serviceTimes")) next.serviceTimes = { items: stored.serviceTimes.items, visibility: draft.serviceTimes.visibility };
  if (has("locations")) next.locations = holdBackLocations(draft.locations, read);
  return next;
}
