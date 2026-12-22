import { pageIssues, toDraft, type MinistryPageDraft, type MinistryPageRead } from "./ministry-page";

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
  if (has("locations")) next.locations = stored.locations.map((location) => ({ ...location, visibility: draft.locations.find((edited) => edited.id === location.id)?.visibility ?? location.visibility }));
  return next;
}
