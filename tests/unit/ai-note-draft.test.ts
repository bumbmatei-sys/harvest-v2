import { describe, expect, it, vi } from "vitest";
import {
  compareNoteDraftRevision, decideNoteDraftRevision, validateNoteDraft,
  validateNoteDraftProposal, validateNoteDraftRevision,
} from "@/lib/ai/note-draft";

const draftId = "00000000-0000-4000-8000-0000000000a1";
const reference = "00000000-0000-4000-8000-000000000002";
const empty = {
  draftId, schemaVersion: 1, revision: 0, approved: null,
  provenance: [{ kind: "document_page", id: reference }],
};
const approved = { ...empty, revision: 1, approved: { title: "First note", content: "Opening paragraph" } };
const proposed = {
  draftId, schemaVersion: 1, expectedRevision: 1,
  proposal: {
    changes: [
      { field: "content", value: "A revised paragraph" },
      { field: "title", value: "Revised note" },
    ],
  },
};

describe("private AI note drafts", () => {
  it("validates server snapshots and accepts a complete first revision", () => {
    expect(validateNoteDraft(empty)).toEqual(empty);
    expect(validateNoteDraft(approved)).toEqual(approved);
    expect(validateNoteDraftRevision(proposed)).toEqual(proposed);
    expect(validateNoteDraftProposal(proposed.proposal)).toEqual(proposed.proposal);
    expect(decideNoteDraftRevision(empty, { ...proposed, expectedRevision: 0 }, "accept"))
      .toEqual({
        status: "accepted",
        draft: { ...empty, revision: 1, approved: { title: "Revised note", content: "A revised paragraph" } },
      });
    expect(decideNoteDraftRevision(empty, {
      ...proposed, expectedRevision: 0, proposal: { changes: [{ field: "title", value: "Only a title" }] },
    }, "accept")).toEqual({ status: "rejected", reason: "incomplete_note" });
  });

  it("compares deterministically, returns the accepted state and leaves the input unchanged", () => {
    const expected = {
      status: "comparable",
      differences: [
        { field: "title", before: "First note", after: "Revised note" },
        { field: "content", before: "Opening paragraph", after: "A revised paragraph" },
      ],
    };
    expect(compareNoteDraftRevision(approved, proposed)).toEqual(expected);
    expect(compareNoteDraftRevision(approved, {
      ...proposed, proposal: { changes: [...proposed.proposal.changes].reverse() },
    })).toEqual(expected);
    const original = structuredClone(approved);
    const result = decideNoteDraftRevision(approved, proposed, "accept");
    expect(result).toEqual({
      status: "accepted",
      draft: { ...approved, revision: 2, approved: { title: "Revised note", content: "A revised paragraph" } },
    });
    expect(approved).toEqual(original);
    if (result.status !== "accepted") throw new Error("Expected an accepted proposal");
    expect(decideNoteDraftRevision(result.draft, proposed, "accept"))
      .toEqual({ status: "rejected", reason: "stale_revision" });
  });

  it("requires the identity, expected revision, version and separate review decision", () => {
    const rejection = (reason: string) => ({ status: "rejected", reason });
    expect(compareNoteDraftRevision(approved, { ...proposed, draftId: reference })).toEqual(rejection("wrong_draft"));
    expect(compareNoteDraftRevision(approved, { ...proposed, draftId: draftId.toUpperCase() }))
      .toEqual(compareNoteDraftRevision(approved, proposed));
    expect(compareNoteDraftRevision(approved, { ...proposed, expectedRevision: 0 })).toEqual(rejection("stale_revision"));
    expect(compareNoteDraftRevision(approved, { ...proposed, expectedRevision: undefined }))
      .toEqual(rejection("invalid_proposal"));
    expect(compareNoteDraftRevision(approved, { ...proposed, schemaVersion: 2 }))
      .toEqual(rejection("invalid_proposal"));
    expect(validateNoteDraft({ ...approved, schemaVersion: 2 })).toBeNull();
    expect(decideNoteDraftRevision(approved, proposed, { approved: true })).toEqual(rejection("invalid_decision"));
    expect(decideNoteDraftRevision(approved, proposed, "reject")).toEqual(rejection("user_rejected"));
    expect(compareNoteDraftRevision({ ...approved, revision: Number.MAX_SAFE_INTEGER }, {
      ...proposed, expectedRevision: Number.MAX_SAFE_INTEGER,
    })).toEqual(rejection("revision_limit"));
    expect(compareNoteDraftRevision(approved, {
      ...proposed, proposal: { changes: [{ field: "title", value: "First note" }] },
    })).toEqual(rejection("no_changes"));
  });

  it("bounds UTF-8 fields, raw control characters and serialized JSON size", () => {
    const withText = (title: string, content: string) => ({ ...approved, approved: { title, content } });
    expect(validateNoteDraft(withText("é".repeat(80), "x".repeat(32_768)))).not.toBeNull();
    expect(validateNoteDraft(withText("é".repeat(81), ""))).toBeNull();
    expect(validateNoteDraft(withText("   ", ""))).toBeNull();
    expect(validateNoteDraft(withText("Line\nbreak", ""))).toBeNull();
    expect(validateNoteDraft(withText("Note", "😀".repeat(8_193)))).toBeNull();
    expect(validateNoteDraft(withText("Note", '"'.repeat(32_768)))).toBeNull();
    expect(validateNoteDraft(withText("Note", "NUL\u0000"))).toBeNull();
    expect(validateNoteDraft(withText("Note", String.fromCharCode(0xd800)))).toBeNull();
    expect(validateNoteDraft(withText(String.fromCharCode(0xdc00), ""))).toBeNull();
  });

  it.each(["<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<!-- comment -->", "</script>", "<svg/onload=alert(1)>", "<a/href=x>", "<br/>", "<img alt=\"<\" src=x onerror=alert(1)>"])(
    "rejects raw markup in a model proposal %s", (value) => {
      expect(validateNoteDraftProposal({ changes: [{ field: "content", value }] })).toBeNull();
    },
  );

  it("checks markup in linear time on large unterminated input", () => {
    const started = performance.now();
    expect(validateNoteDraftProposal({ changes: [{ field: "content", value: "<a ".repeat(40_000) }] })).toBeNull();
    expect(validateNoteDraftProposal({ changes: [{ field: "content", value: "<a ".repeat(10_000) }] })).not.toBeNull();
    expect(performance.now() - started).toBeLessThan(200);
  });

  it.each(["Budget a<b by Friday", "Use x<y in the formula", "I <3 this", "a < b and c > d"])(
    "accepts an ordinary comparison %s", (value) => {
      expect(validateNoteDraftProposal({ changes: [{ field: "content", value }] })).not.toBeNull();
    },
  );

  it("keeps literal text inert and compare/accept/reject performs no external side effects", () => {
    const fetch = vi.fn(() => { throw new Error("Unexpected network request"); });
    vi.stubGlobal("fetch", fetch);
    try {
      const value = "2 < 3. &lt;script&gt; is literal. [Link](javascript:example) stays text.";
      const revision = { ...proposed, proposal: { changes: [{ field: "content", value }] } };
      expect(compareNoteDraftRevision(approved, revision)).toMatchObject({ status: "comparable" });
      expect(decideNoteDraftRevision(approved, revision, "reject")).toMatchObject({ status: "rejected" });
      expect(decideNoteDraftRevision(approved, revision, "accept"))
        .toMatchObject({ status: "accepted", draft: { approved: { content: value } } });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("fails closed for malformed provenance, repeated changes and nested or external operations", () => {
    expect(validateNoteDraft({ ...approved, approved: null })).toBeNull();
    expect(validateNoteDraft({ ...approved, provenance: [{ kind: "person", id: reference }] })).toBeNull();
    expect(validateNoteDraft({ ...approved, provenance: [{ kind: "document", id: "fake" }] })).toBeNull();
    expect(validateNoteDraft({ ...approved, provenance: [{ kind: "document", id: reference, url: "hidden" }] })).toBeNull();
    expect(validateNoteDraft({ ...approved, provenance: [...approved.provenance, ...approved.provenance] })).toBeNull();
    expect(validateNoteDraft({ ...approved, provenance: Array.from({ length: 9 }, (_, i) => ({
      kind: "document", id: `00000000-0000-4000-8000-00000000000${i}`,
    })) })).toBeNull();
    expect(validateNoteDraftProposal({ changes: [proposed.proposal.changes[0], proposed.proposal.changes[0]] })).toBeNull();
    expect(validateNoteDraftProposal({ changes: [...proposed.proposal.changes, proposed.proposal.changes[0]] })).toBeNull();
    expect(validateNoteDraftProposal({ changes: [] })).toBeNull();
    expect(validateNoteDraftProposal({ changes: [{ field: "content", value: { node: { text: "nested" } } }] })).toBeNull();
    expect(validateNoteDraftProposal({ changes: proposed.proposal.changes, draftId })).toBeNull();
    for (const action of ["save", "publish", "send", "share", "delete", "permission"]) {
      expect(validateNoteDraftRevision({ ...proposed, [action]: true })).toBeNull();
    }
  });
});
