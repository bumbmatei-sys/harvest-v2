import { z } from "zod";

export const NOTE_DRAFT_VERSION = 1;
const MAX_SERIALIZED_BYTES = 64 * 1024;
const MAX_REVISION = Number.MAX_SAFE_INTEGER;
const encoder = new TextEncoder();
const uuid = z.uuid().transform((value) => value.toLowerCase());
const revision = z.number().int().min(0).max(MAX_REVISION);
const version = z.literal(NOTE_DRAFT_VERSION);

// Keep entities, Markdown and URLs literal. Reject complete markup (a tag with its closing
// bracket, a closing-tag opener, comments and processing instructions) and control characters,
// but not an ordinary comparison such as "a<b". Consumers must always insert the values as text.
// Linear-time checks: a tag name followed by whitespace or "/" is markup when any ">" follows it.
const markupStart = /<\/[a-z]|<!|<\?|<[a-z][a-z0-9-]*>/iu;
const tagWithAttributes = /<[a-z][a-z0-9-]*[\s/]/iu;
function hasMarkup(value: string) {
  if (markupStart.test(value)) return true;
  const index = value.search(tagWithAttributes);
  return index >= 0 && value.includes(">", index);
}
const plainText = (max: number) => z.string().max(max).refine(
  (value) => encoder.encode(value).byteLength <= max && !hasMarkup(value) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    && value.isWellFormed(),
);
const title = plainText(160).refine((value) => value.trim().length > 0 && !/[\r\n\t]/u.test(value));
const content = plainText(32 * 1024);

const approvedNote = z.strictObject({ title, content });
const provenanceRef = z.strictObject({
  kind: z.enum(["document", "document_page"]),
  id: uuid,
});
const provenance = z.array(provenanceRef).max(8).refine(
  (refs) => new Set(refs.map(({ kind, id }) => `${kind}:${id}`)).size === refs.length,
);
const noteDraft = z.strictObject({
  schemaVersion: version,
  draftId: uuid,
  revision,
  approved: approvedNote.nullable(),
  provenance: provenance.optional(),
}).refine((value) => (value.revision === 0) === (value.approved === null));

const change = z.discriminatedUnion("field", [
  z.strictObject({ field: z.literal("title"), value: title }),
  z.strictObject({ field: z.literal("content"), value: content }),
]);

// This is the only shape intended for AI output. Trusted code attaches the
// draft ID and expected revision from the authorized snapshot separately.
const proposedContent = z.strictObject({
  changes: z.array(change).min(1).max(2).refine(
    (changes) => new Set(changes.map(({ field }) => field)).size === changes.length,
  ),
});
const proposedRevision = z.strictObject({
  schemaVersion: version,
  draftId: uuid,
  expectedRevision: revision,
  proposal: proposedContent,
});
const reviewDecision = z.enum(["accept", "reject"]);

export type NoteDraft = z.infer<typeof noteDraft>;
export type NoteDraftRevision = z.infer<typeof proposedRevision>;
type ProposedContent = z.infer<typeof proposedContent>;
type DraftDifference = {
  field: "title" | "content";
  before: string | null;
  after: string;
};
type Rejection = {
  status: "rejected";
  reason: "invalid_draft" | "invalid_proposal" | "invalid_decision" | "wrong_draft" |
    "stale_revision" | "incomplete_note" | "no_changes" | "revision_limit" | "user_rejected";
};
type Comparison = Rejection | { status: "comparable"; differences: DraftDifference[] };

function withinSize(value: object): boolean {
  return encoder.encode(JSON.stringify(value)).byteLength <= MAX_SERIALIZED_BYTES;
}

export function validateNoteDraft(input: unknown): NoteDraft | null {
  const result = noteDraft.safeParse(input);
  return result.success && withinSize(result.data) ? result.data : null;
}

export function validateNoteDraftProposal(input: unknown): ProposedContent | null {
  const result = proposedContent.safeParse(input);
  return result.success && withinSize(result.data) ? result.data : null;
}

export function validateNoteDraftRevision(input: unknown): NoteDraftRevision | null {
  const result = proposedRevision.safeParse(input);
  return result.success && withinSize(result.data) ? result.data : null;
}

function prepareRevision(draftInput: unknown, revisionInput: unknown):
  Rejection | { status: "comparable"; differences: DraftDifference[]; next: NoteDraft } {
  const draft = validateNoteDraft(draftInput);
  if (!draft) return { status: "rejected", reason: "invalid_draft" };
  const proposal = validateNoteDraftRevision(revisionInput);
  if (!proposal) return { status: "rejected", reason: "invalid_proposal" };
  if (draft.draftId !== proposal.draftId) return { status: "rejected", reason: "wrong_draft" };
  if (draft.revision !== proposal.expectedRevision) return { status: "rejected", reason: "stale_revision" };
  if (draft.revision === MAX_REVISION) return { status: "rejected", reason: "revision_limit" };

  const changes = new Map(proposal.proposal.changes.map(({ field, value }) => [field, value]));
  const nextTitle = changes.get("title") ?? draft.approved?.title;
  const nextContent = changes.get("content") ?? draft.approved?.content;
  if (nextTitle === undefined || nextContent === undefined) {
    return { status: "rejected", reason: "incomplete_note" };
  }

  const next = validateNoteDraft({
    ...draft,
    revision: draft.revision + 1,
    approved: { title: nextTitle, content: nextContent },
  });
  if (!next) return { status: "rejected", reason: "invalid_draft" };

  const differences: DraftDifference[] = [];
  if (draft.approved?.title !== nextTitle) {
    differences.push({ field: "title", before: draft.approved?.title ?? null, after: nextTitle });
  }
  if (draft.approved?.content !== nextContent) {
    differences.push({ field: "content", before: draft.approved?.content ?? null, after: nextContent });
  }
  if (differences.length === 0) return { status: "rejected", reason: "no_changes" };
  return { status: "comparable", differences, next };
}

export function compareNoteDraftRevision(draft: unknown, proposal: unknown): Comparison {
  const prepared = prepareRevision(draft, proposal);
  if (prepared.status === "rejected") return prepared;
  return { status: "comparable", differences: prepared.differences };
}

export function decideNoteDraftRevision(
  draft: unknown,
  proposal: unknown,
  decision: unknown,
): Rejection | { status: "accepted"; draft: NoteDraft } {
  const review = reviewDecision.safeParse(decision);
  if (!review.success) return { status: "rejected", reason: "invalid_decision" };
  const prepared = prepareRevision(draft, proposal);
  if (prepared.status === "rejected") return prepared;
  if (review.data === "reject") return { status: "rejected", reason: "user_rejected" };
  return { status: "accepted", draft: prepared.next };
}
