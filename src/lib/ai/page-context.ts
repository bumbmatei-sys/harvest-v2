import { z } from "zod";

const canonicalId = z.uuid().transform((id) => id.toLowerCase());

export const pageContextReferenceSchema = z.strictObject({
  kind: z.enum(["person", "myTask"]),
  workspaceId: canonicalId,
  recordId: canonicalId,
});

export const pageContextSelectionSchema = z.discriminatedUnion("includePageContext", [
  z.strictObject({ includePageContext: z.literal(false) }),
  z.strictObject({ includePageContext: z.literal(true), reference: pageContextReferenceSchema }),
]);

export type PageContextReference = z.infer<typeof pageContextReferenceSchema>;
export type PageContextSelection = z.input<typeof pageContextSelectionSchema>;
