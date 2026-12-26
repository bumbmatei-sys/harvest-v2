import { z } from "zod";
import { partOf, type BlockType } from "./blocks";

const unwrapped = (schema: z.ZodType): z.ZodType => schema instanceof z.ZodOptional ? unwrapped(schema.unwrap() as z.ZodType) : schema;

/** How long a text of a part may be ("heading", or "items.2.title" for a row's), as its schema says; undefined where there is no limit to hold. */
export function maxLength(type: BlockType, field: string): number | undefined {
  const [name, index, key] = field.split(".");
  let found = unwrapped(partOf(type).schema.shape[name!] as z.ZodType);
  if (index !== undefined && found instanceof z.ZodArray) found = unwrapped((unwrapped(found.element as z.ZodType) as z.ZodObject).shape[key!] as z.ZodType);
  return found instanceof z.ZodString ? found.maxLength ?? undefined : undefined;
}

/** The first `max` characters, never ending inside a merge tag (half a tag would be sent as typed). */
export function clip(value: string, max: number | undefined) {
  if (max === undefined || value.length <= max) return value;
  const cut = value.slice(0, max), open = cut.lastIndexOf("{{");
  return open > cut.lastIndexOf("}}") && /^\{\{(firstName|ministryName)\}\}/.test(value.slice(open)) ? cut.slice(0, open) : cut;
}
