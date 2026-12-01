import { z } from "zod";

export const SURFACE_MAX_BYTES = 8_192;
const maxBlocks = 20;
const maxColumns = 8;
const maxSeries = 2;

const stableId = z.string().max(48).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const plainCharacters = /^[\p{L}\p{M}\p{N} .,;!?:"'’–—%()&/+#-]+$/u;
const multilineCharacters = /^[\p{L}\p{M}\p{N} .,;!?:"'’–—%()&/+#\n-]+$/u;
// Host-shaped text (a letter, a dot, then two or more letters or digits; a number, a dot, then a letter;
// or a dotted IP address) is rejected. Decimals and abbreviations such as "1.5", "e.g." and "10 a.m." are not.
const urlLike = /\b[a-z][a-z0-9+.-]*:[^\s]|\p{L}\.[\p{L}\p{N}]{2,}|\p{N}\.\p{L}|\d+\.\d+\.\d+\.\d+/iu;
const scriptLike = /\b(?:import\s+.+\s+from|export\s+(?:default|const|function))\b|^(?:const|let|var|throw|debugger|await|new|return)\b/;
// Statement keywords count only in the upper-case form SQL is usually written in, so ordinary
// sentences such as "Select 3 people from the list" stay valid. Schema keywords match in any case.
const sqlLike = /\b(?:(?:SELECT|DELETE)\s+.+?\s+FROM|SELECT\s+(?:\d+|NULL|TRUE|FALSE)|INSERT\s+INTO|UPDATE\s+.+?\s+SET|(?:GRANT|REVOKE)\s+.+?\s+ON|COPY\s+.+?\s+(?:TO|FROM))\b/;
// HTML character references are not plain text, even though ; and & are allowed separately.
// Browsers also decode numeric and common named references without the semicolon, even before a letter
// ("&ltb" becomes "<b"). "Q&A" and "R&D" stay valid.
const entityLike = /&#|&(?:[a-z][a-z0-9]*;|lt|gt|amp|quot|apos|nbsp)/i;
const ddlLike = /\b(?:create|alter|drop|truncate)\s+(?:table|view|database|schema|role|index|extension)\b/i;

function plainText(max: number, multiline = false) {
  return z.string().max(max).trim().min(1).refine((value) => {
    const normalized = value.normalize("NFKC");
    return (multiline ? multilineCharacters : plainCharacters).test(normalized) && !urlLike.test(normalized)
      && !scriptLike.test(normalized) && !sqlLike.test(normalized) && !ddlLike.test(normalized) && !entityLike.test(normalized);
  }, "Expected plain display text");
}

const label = plainText(80);
const metricSource = z.strictObject({
  kind: z.literal("metric"),
  key: z.enum(["peopleTotal", "organizationsTotal", "myOpenTasksTotal"]),
});
const recordSource = z.strictObject({
  kind: z.literal("records"),
  key: z.enum(["people", "organizations", "myTasks"]),
});
const taskPrioritySource = z.strictObject({
  kind: z.literal("series"),
  key: z.literal("myTasksByPriority"),
});
const column = z.strictObject({
  field: z.enum(["displayName", "status", "priority", "dueAt"]),
  label,
});
const series = z.strictObject({ key: z.enum(["open", "done"]), label });

const block = z.discriminatedUnion("kind", [
  z.strictObject({ id: stableId, kind: z.literal("metric"), label, source: metricSource }),
  z.strictObject({ id: stableId, kind: z.literal("recordTable"), label, source: recordSource, columns: z.array(column).min(1).max(maxColumns) }),
  z.strictObject({ id: stableId, kind: z.literal("recordList"), label, source: recordSource }),
  z.strictObject({ id: stableId, kind: z.literal("barChart"), label, source: taskPrioritySource, series: z.array(series).min(1).max(maxSeries) }),
  z.strictObject({ id: stableId, kind: z.literal("text"), text: plainText(1_000, true) }),
  z.strictObject({ id: stableId, kind: z.literal("emptyState"), text: plainText(240, true) }),
]);

const layout = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stack") }),
  z.strictObject({ kind: z.literal("grid"), columns: z.int().min(2).max(3) }),
  z.strictObject({ kind: z.literal("split"), firstPaneBlocks: z.int().min(1).max(maxBlocks - 1) }),
]);

/** Flat by design. Only the table and chart descriptors contain nested arrays. */
export const surfaceSpecSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: stableId,
  title: plainText(120),
  layout,
  blocks: z.array(block).min(1).max(maxBlocks),
}).superRefine((spec, ctx) => {
  const ids = new Set<string>();
  for (const [index, item] of spec.blocks.entries()) {
    if (ids.has(item.id)) ctx.addIssue({ code: "custom", path: ["blocks", index, "id"], message: "Duplicate block ID" });
    ids.add(item.id);

    if (item.kind === "recordTable") {
      const fields = item.columns.map(({ field }) => field);
      const allowedFields = item.source.key === "myTasks" ? ["status", "priority", "dueAt"] : ["displayName"];
      if (new Set(fields).size !== fields.length || fields.some((field) => !allowedFields.includes(field))) {
        ctx.addIssue({ code: "custom", path: ["blocks", index, "columns"], message: "Expected distinct fields from the referenced source" });
      }
    }
    if (item.kind === "barChart" && new Set(item.series.map(({ key }) => key)).size !== item.series.length) {
      ctx.addIssue({ code: "custom", path: ["blocks", index, "series"], message: "Expected distinct series keys" });
    }
  }
  if (spec.layout.kind === "split" && spec.layout.firstPaneBlocks >= spec.blocks.length) {
    ctx.addIssue({ code: "custom", path: ["layout", "firstPaneBlocks"], message: "Both panes require at least one block" });
  }
  if (new TextEncoder().encode(JSON.stringify(spec)).length > SURFACE_MAX_BYTES) {
    ctx.addIssue({ code: "custom", message: "Surface exceeds the serialized size limit" });
  }
});

export type SurfaceSpec = z.infer<typeof surfaceSpecSchema>;

/** Validation rebuilds each object in schema field order. Array order controls presentation. */
export function serializeSurfaceSpec(raw: unknown) {
  return JSON.stringify(surfaceSpecSchema.parse(raw));
}
