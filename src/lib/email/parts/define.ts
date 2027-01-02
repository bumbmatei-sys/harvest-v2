import type { z } from "zod";
import type { EmailKit, Part } from "../kit";
import type { Picture } from "../schema";

/** A setting of a block in the editor: a key of the block (or of one of its rows) and how it is changed. */
export type Field = [key: string, kind: "text" | "area" | "url" | "switch" | "picture" | "date" | { select: readonly string[] }];
export type Copy = (key: string) => string;
/** One block, in one file: its data, the email it becomes, its settings and the words that name it. */
export type EmailPart<S extends z.ZodObject = z.ZodObject> = {
  type: string; schema: S;
  create(id: string, copy: Copy): NoInfer<z.infer<S>>;
  render(block: NoInfer<z.infer<S>>, kit: EmailKit): Part;
  fields: Field[];
  /** The fields of one row, for a block that lists several. */
  rows?: { fields: Field[]; max: number; empty: unknown };
  summary(block: NoInfer<z.infer<S>>): string;
  pictures?(block: NoInfer<z.infer<S>>): Picture[];
  /** Links the writer gave words to: each needs a secure address before sending. */
  links?(block: NoInfer<z.infer<S>>): { label: string; url: string }[];
};
/** The schema first, so the rest is checked against the type it describes. */
export const definePart = <S extends z.ZodObject>(schema: S) => (part: Omit<EmailPart<S>, "schema">): EmailPart<S> => ({ ...part, schema });
export const empty: Part = { html: "", text: "" };
