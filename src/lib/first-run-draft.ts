import type { CreateKindId } from "./first-run";

/**
 * First-run "Save draft": the real item, created as a draft through the create action it already has (the same routes the create screens call). Kinds without a draft-capable
 * create (an event needs its times; a social post needs a destination) open their real create screen with the name filled in instead (`fallbackPath`).
 */
/** A URL-safe address from a title: lower case letters, digits and hyphens, with a short random tail so two drafts with one name never collide. */
export function slugFor(title: string, tail: string) {
  const base = title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36).replace(/-+$/g, "");
  return `${base || "draft"}-${tail}`;
}
export type DraftCall = { path: string; body: unknown; headers?: Record<string, string> };
/** The create call for a kind, relative to `/api/workspaces/{id}`; null where the kind has no draft-capable create (see `fallbackPath`). Forms take a second step (rename). */
export function draftCall(kind: CreateKindId, title: string, options: { campaignType?: "local_outreach" | "mission_trip" | "custom_project"; key: string; tail: string }): DraftCall | null {
  const name = title.trim(), idempotency = { "Idempotency-Key": options.key };
  switch (kind) {
    case "person": return { path: "/contacts", body: { name } };
    case "campaign": return { path: "/campaigns", body: { name, type: options.campaignType ?? "custom_project" }, headers: idempotency };
    case "community": return { path: "/communities", body: { name, slug: slugFor(name, options.tail) } };
    case "course": return { path: "/catalog", body: { kind: "course", slug: slugFor(name, options.tail), title: name, sections: [] } };
    case "digitalProduct": return { path: "/catalog", body: { kind: "download", slug: slugFor(name, options.tail), title: name, fileIds: [] } };
    case "fundraiser": return { path: "/fundraising", body: { title: name }, headers: idempotency };
    case "form": return { path: "/crm/forms", body: { template: null, destination: { type: "people" } } };
    default: return null;
  }
}
/** The real create screen of a kind that cannot be drafted from a name alone, with the name in the address (the screen reads it into its own field). */
export function fallbackPath(kind: CreateKindId, title: string) {
  const name = encodeURIComponent(title.trim());
  return kind === "event" ? `/events/new?title=${name}` : kind === "socialPost" ? `/social/compose?text=${name}` : null;
}
/** Where a saved draft opens inside the ministry (the page the saved-draft row on Home links to). */
export function savedDraftPath(kind: CreateKindId, id: string) {
  switch (kind) {
    case "person": return `/crm/people/${id}`;
    case "campaign": return `/campaigns/${id}`;
    case "community": return `/communities/${id}/edit`;
    case "course": case "digitalProduct": return `/products/${id}`;
    case "fundraiser": return `/giving/fundraising/${id}`;
    case "form": return `/crm/forms/${id}`;
    default: return null;
  }
}
export const savedDraftKinds = ["person", "campaign", "community", "course", "digitalProduct", "fundraiser", "form"] as const satisfies readonly CreateKindId[];
export type SavedDraftKind = typeof savedDraftKinds[number];
/** `?saved=<kind>.<id>` on the ministry Home. */
export function parseSavedDraft(value: string | undefined): { kind: SavedDraftKind; id: string } | null {
  const match = /^([a-zA-Z]+)\.([0-9a-f-]{36})$/.exec(value ?? "");
  const kind = savedDraftKinds.find((item) => item === match?.[1]);
  return match && kind ? { kind, id: match[2] } : null;
}
