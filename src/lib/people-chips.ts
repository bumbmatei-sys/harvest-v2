import { contactKinds, type ContactKind } from "./contact-kinds";
import { serializeFilter, type FieldDefinition, type Filter, type ViewState } from "./crm-fields";

/**
 * The phone People list's chips (founder decision, 4 Dec 2026, prototype contacts()): All, the ministry's most used person tags (Harvest has no
 * built-in tags; a tag is an option of a select or multi-select person field the ministry defined), then Starred (the caller's own stars).
 * Each chip is a preset that replaces the list's conditions with exactly its one filter, as a saved view does; All clears them. The consent
 * filters stay in the filter popover.
 */
export type PeopleTag = { field: string; value: string; label: string };
export type PeopleChip = { id: string; kind: "all" | "tag" | "personKind" | "followUp" | "starred"; label: string; filter: Filter | null; active: boolean };

export const starredFilter: Filter = { field: "starred", op: "is", value: "true" };
/** The Follow-ups chip (R4): people with an open follow-up case the caller can see (server: `followUpCondition`). */
export const followUpFilter: Filter = { field: "follow_up", op: "is", value: "true" };
export const tagFilter = (tag: PeopleTag): Filter => ({ field: tag.field, op: "any_of", value: [tag.value] });

export const kindFilter = (kind: ContactKind): Filter => ({ field: "kind", op: "any_of", value: [kind] });

const same = (a: Filter, b: Filter) => serializeFilter(a) === serializeFilter(b);
/** The one chip filter the state carries, when the state is exactly one chip's preset (no other condition, no source rule). */
function onlyFilter(state: Pick<ViewState, "filters" | "sources">) {
  return state.sources.length === 0 && state.filters.length === 1 ? state.filters[0] : null;
}

/** `labels.kinds` present adds Members, Visitors and Donors (the kinds staff set by hand). `labels.followUps` present adds the Follow-ups chip after the tags (the page passes it only to members who work follow-ups). */
export function peopleChips(tags: readonly PeopleTag[], state: Pick<ViewState, "filters" | "sources">, labels: { all: string; starred: string; followUps?: string; kinds?: Partial<Record<ContactKind, string>> }): PeopleChip[] {
  const only = onlyFilter(state);
  const chip = (id: string, kind: PeopleChip["kind"], label: string, filter: Filter | null): PeopleChip =>
    ({ id, kind, label, filter, active: filter === null ? state.filters.length === 0 && state.sources.length === 0 : !!only && same(only, filter) });
  return [chip("all", "all", labels.all, null), ...tags.map((tag) => chip(`tag:${tag.field}:${tag.value}`, "tag", tag.label, tagFilter(tag))),
    ...contactKinds.flatMap((kind) => (labels.kinds?.[kind] ? [chip(`kind:${kind}`, "personKind", labels.kinds[kind], kindFilter(kind))] : [])),
    ...(labels.followUps ? [chip("followUp", "followUp", labels.followUps, followUpFilter)] : []), chip("starred", "starred", labels.starred, starredFilter)];
}

/** True when `filter` is one of the chips' presets (the phone hides its removable chip, since the chip row already shows it). */
export function isChipFilter(filter: Filter, tags: readonly PeopleTag[]) {
  return same(filter, starredFilter) || same(filter, followUpFilter) || contactKinds.some((kind) => same(filter, kindFilter(kind))) || tags.some((tag) => same(filter, tagFilter(tag)));
}

/** The phone People row's caption (prototype: "Partner · Hope Church"): the person's first tag and primary organization; null when neither. */
export function personCaption(tag: string | null, organization: string | null | undefined) {
  const parts = [tag, organization].filter((part): part is string => !!part && part.trim() !== "");
  return parts.length ? parts.join(" · ") : null;
}

/** Every tag a person carries, in field and option order (the People list's tags column). */
export function personTags(fields: readonly Pick<FieldDefinition, "key" | "type" | "options" | "archivedAt">[], custom: Record<string, unknown>) {
  const labels: string[] = [];
  for (const field of fields) {
    if (field.archivedAt || (field.type !== "select" && field.type !== "multi_select")) continue;
    const raw = custom[field.key];
    const values = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? [raw] : [];
    for (const option of field.options) if (values.includes(option.value)) labels.push(option.label);
  }
  return labels;
}

/** A person's first tag (the People row's "role"): the first option they carry in the first tag field, in field and option order. */
export function firstTag(fields: readonly Pick<FieldDefinition, "key" | "type" | "options" | "archivedAt">[], custom: Record<string, unknown>) {
  return personTags(fields, custom)[0] ?? null;
}
