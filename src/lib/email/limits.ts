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

/** A merge tag is one thing; every other character is its own. */
const units = (value: string) => value.match(/\{\{(?:firstName|ministryName)\}\}|[\s\S]/gu) ?? [];

/** What a text becomes when `next` is typed or pasted over `prev` and may not be longer than `max`: what stood there stays, and of what is new only
 *  what still fits is taken (never half a tag). `caret` is where the cursor then stands, after what was taken. */
export function fit(prev: string, next: string, max: number | undefined) {
  if (max === undefined || next.length <= max) return { value: next, caret: undefined };
  const was = units(prev), now = units(next);
  let head = 0, tail = 0;
  while (head < was.length && head < now.length && was[head] === now[head]) head++;
  while (tail < was.length - head && tail < now.length - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  const before = now.slice(0, head).join(""), after = now.slice(now.length - tail).join("");
  let taken = "";
  for (const unit of now.slice(head, now.length - tail)) {
    if (before.length + taken.length + unit.length + after.length > max) break;
    taken += unit;
  }
  return { value: before + taken + after, caret: before.length + taken.length };
}
