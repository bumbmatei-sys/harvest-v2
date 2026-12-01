import { describe, expect, it } from "vitest";
import { serializeSurfaceSpec, surfaceSpecSchema, SURFACE_MAX_BYTES, type SurfaceSpec } from "../../src/lib/ai/surface-spec";

const fixture = {
  schemaVersion: 1,
  id: "follow-up",
  title: "Follow-up workspace",
  layout: { kind: "grid", columns: 2 },
  blocks: [
    { id: "open-total", kind: "metric", label: "My open tasks", source: { kind: "metric", key: "myOpenTasksTotal" } },
    { id: "task-table", kind: "recordTable", label: "My tasks", source: { kind: "records", key: "myTasks" }, columns: [{ field: "status", label: "Status" }] },
    { id: "people-list", kind: "recordList", label: "People", source: { kind: "records", key: "people" } },
    { id: "priority-chart", kind: "barChart", label: "Tasks by priority", source: { kind: "series", key: "myTasksByPriority" }, series: [{ key: "open", label: "Open" }, { key: "done", label: "Done" }] },
    { id: "intro", kind: "text", text: "Review your assigned follow-up tasks." },
    { id: "empty", kind: "emptyState", text: "No tasks are due." },
  ],
} satisfies SurfaceSpec;

const succeeds = (raw: unknown) => surfaceSpecSchema.safeParse(raw).success;

describe("surface specification v1", () => {
  it("accepts every registered block and all three layout types", () => {
    expect(surfaceSpecSchema.parse(fixture)).toEqual(fixture);
    expect(succeeds({ ...fixture, layout: { kind: "stack" } })).toBe(true);
    expect(succeeds({ ...fixture, layout: { kind: "split", firstPaneBlocks: 2 } })).toBe(true);
    expect(succeeds({ ...fixture, layout: { kind: "split", firstPaneBlocks: fixture.blocks.length } })).toBe(false);
    expect(succeeds({ ...fixture, layout: { kind: "grid", columns: 4 } })).toBe(false);
  });

  it("rejects unknown versions, blocks and extra keys at every level", () => {
    expect(succeeds({ ...fixture, schemaVersion: 2 })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ id: "editor", kind: "component" }] })).toBe(false);
    expect(succeeds({ ...fixture, tool: "crm_create_task" })).toBe(false);
    expect(succeeds({ ...fixture, layout: { kind: "stack", children: [] } })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...fixture.blocks[4], onClick: "OPEN" }] })).toBe(false);
    expect(succeeds(JSON.parse(serializeSurfaceSpec(fixture).replace(/^{/, '{"__proto__":{},')))).toBe(false);
  });

  it("rejects duplicate IDs, invalid IDs and nested blocks", () => {
    expect(succeeds({ ...fixture, blocks: [...fixture.blocks, fixture.blocks[0]] })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...fixture.blocks[4], id: "../intro" }] })).toBe(false);
    let nested: unknown = fixture.blocks[4];
    for (let depth = 0; depth < 1_000; depth++) nested = { ...fixture.blocks[4], children: [nested] };
    expect(succeeds({ ...fixture, blocks: [nested] })).toBe(false);
  });

  it.each([
    "<script>alert(1)</script>", "<Widget />", "&lt;img&gt;", "＜script＞",
    "return globalThis.fetch('https://example.invalid')", "import Widget from Widget",
    "SELECT name FROM contacts", "SELECT 1", "DROP TABLE contacts", "COPY contacts TO PROGRAM 'id'",
    "new Widget", "javascript:alert", "https://example.invalid", "www.example.invalid", "example.invalid",
    "mailto:test", "custom:external", "192.168.1.1/admin", "Dr.Smith", "contact@example", "&#60script&#62", "&ltb", "&ltscript", "&gtx", "&amp",
    "hidden\u202Etext",
  ])("rejects unsafe display content %s", (text) => {
    expect(succeeds({ ...fixture, blocks: [{ id: "copy", kind: "text", text }] })).toBe(false);
    expect(succeeds({ ...fixture, title: text })).toBe(false);
  });

  it.each([
    "Completion is 1.5 percent.", "Select 3 people from the list to call this week.", "Delete old drafts from your list first.",
    "Update the team and set a date.", "Open tasks (mine)", "Q&A follow ups", "Tasks / week", "Return visits", "New people",
    "Starts at 10 a.m.", "Groups, e.g. youth", "Two items; one left", "R&D budget", "Tom & Jerry", "AT&T",
  ])("accepts ordinary display text %s", (text) => {
    expect(succeeds({ ...fixture, blocks: [{ id: "copy", kind: "text", text }] })).toBe(true);
    expect(succeeds({ ...fixture, title: text })).toBe(true);
  });

  it("allows line breaks in text and empty states but not in titles or labels", () => {
    expect(succeeds({ ...fixture, blocks: [{ id: "copy", kind: "text", text: "Line one.\nLine two." }] })).toBe(true);
    expect(succeeds({ ...fixture, blocks: [{ id: "copy", kind: "emptyState", text: "Nothing yet.\nCheck back later." }] })).toBe(true);
    expect(succeeds({ ...fixture, title: "Line one.\nLine two." })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...fixture.blocks[0], label: "Line one.\nLine two." }] })).toBe(false);
  });

  it("validates source keys, descriptor fields and the entire reference shape", () => {
    const table = fixture.blocks[1];
    if (table.kind !== "recordTable") throw new Error("Missing table fixture");
    for (const source of ["myTasks", { kind: "records", key: "crm_list_my_tasks" }, { kind: "records", key: "myTasks", tenantId: "foreign" },
      { kind: "records", key: "myTasks", rows: [] }, { kind: "metric", key: "myOpenTasksTotal" }]) {
      expect(succeeds({ ...fixture, blocks: [{ ...table, source }] })).toBe(false);
    }
    expect(succeeds({ ...fixture, blocks: [{ ...table, columns: [{ field: "email", label: "Email" }] }] })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...table, columns: [{ field: "displayName", label: "Name" }] }] })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...table, columns: [...table.columns, ...table.columns] }] })).toBe(false);
  });

  it("bounds block, column, series and text counts and the serialized UTF-8 size", () => {
    const twentyOne = Array.from({ length: 21 }, (_, index) => ({ id: `copy-${index}`, kind: "text", text: "Read this." }));
    expect(succeeds({ ...fixture, blocks: twentyOne })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...fixture.blocks[1], columns: Array(9).fill({ field: "status", label: "Status" }) }] })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ ...fixture.blocks[3], series: Array(3).fill({ key: "open", label: "Open" }) }] })).toBe(false);
    expect(succeeds({ ...fixture, blocks: [{ id: "long", kind: "text", text: "a".repeat(1_001) }] })).toBe(false);
    const oversized = { ...fixture, blocks: Array.from({ length: 6 }, (_, index) => ({ id: `copy-${index}`, kind: "text", text: "界".repeat(500) })) };
    expect(JSON.stringify(oversized).length).toBeLessThan(SURFACE_MAX_BYTES);
    expect(new TextEncoder().encode(JSON.stringify(oversized)).length).toBeGreaterThan(SURFACE_MAX_BYTES);
    expect(succeeds(oversized)).toBe(false);
  });

  it("serializes the canonical shape deterministically and preserves block order", () => {
    const reordered = {
      blocks: fixture.blocks.map((block) => Object.fromEntries(Object.entries(block).reverse())),
      layout: { columns: 2, kind: "grid" },
      title: `  ${fixture.title}  `,
      id: fixture.id,
      schemaVersion: fixture.schemaVersion,
    };
    const encoded = serializeSurfaceSpec(fixture);
    expect(serializeSurfaceSpec(reordered)).toBe(encoded);
    expect(serializeSurfaceSpec(JSON.parse(encoded))).toBe(encoded);
    expect(serializeSurfaceSpec({ ...fixture, blocks: [...fixture.blocks].reverse() })).not.toBe(encoded);
  });
});
