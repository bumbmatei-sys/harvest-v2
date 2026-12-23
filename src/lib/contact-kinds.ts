import { z } from "zod";

/**
 * What kind of person someone is, as the ministry's staff say (founder, 23 Dec 2026). A label set by hand only: nothing sets it
 * automatically, and "donor" says nothing about gifts, so it is readable by anyone who may read the person.
 */
export const contactKinds = ["member", "visitor", "donor"] as const;
export type ContactKind = typeof contactKinds[number];
/** A set, kept in the order above. */
export const kindsField = z.array(z.enum(contactKinds)).max(20).transform((values) => contactKinds.filter((kind) => values.includes(kind)));
export const bulkKindsInput = z.object({
  ids: z.array(z.uuid()).min(1).max(100), add: kindsField.default([]), remove: kindsField.default([]),
}).strict().refine((value) => (value.add.length > 0 || value.remove.length > 0) && !value.add.some((kind) => value.remove.includes(kind)));
export type BulkKindsInput = z.input<typeof bulkKindsInput>;
/** A CSV cell: "Member, Donor" (also ; or |). Null when a word is not a kind. */
export function parseKinds(cell: string, names: Record<string, ContactKind> = Object.fromEntries(contactKinds.map((kind) => [kind, kind]))): ContactKind[] | null {
  const words = cell.split(/[,;|]/).map((word) => word.trim().toLowerCase()).filter(Boolean);
  if (words.some((word) => !names[word])) return null;
  return contactKinds.filter((kind) => words.some((word) => names[word] === kind));
}
