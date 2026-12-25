import { z } from "zod";
import { base, text } from "../schema";
import { definePart, empty } from "./define";

export const title = definePart(z.object({ ...base, type: z.literal("title"), text: text(100) }).strict())({
  type: "title",
  create: (id, c) => ({ id, type: "title", text: c("title") }),
  fields: [["text", "text"]],
  summary: (block) => block.text,
  render(block, kit) {
    if (!block.text.trim()) return empty;
    return { html: kit.fullRow(`<h2 class="em-ink"${kit.edit("text")} style="${kit.line(21, 27, 650, kit.bgInk, `letter-spacing:-0.025em;margin:${kit.afterCard() ? 16 : 30}px 4px 12px`)}">${kit.esc(block.text)}</h2>`), text: kit.merge(block.text).toUpperCase() };
  },
});
