import { z } from "zod";
import { base } from "../schema";
import { richDoc, richParagraphs } from "../rich";
import { definePart, empty } from "./define";
import { plainText } from "../../rich-text";

/** A letter: what the writer says, as written. */
export const letter = definePart(z.object({ ...base, type: z.literal("text"), doc: richDoc }).strict())({
  type: "text",
  create: (id, c) => ({ id, type: "text", doc: richParagraphs(c("text")) }),
  fields: [],
  summary: (block) => plainText(block.doc).slice(0, 80),
  render(block, kit) {
    const parts = block.doc.content.map(kit.rich);
    // A part nobody wrote in takes no room in the email.
    if (parts.every(p => !p.text.trim() && !/<(img|hr|li)\b/.test(p.html))) return empty;
    return { html: kit.fullRow(`<div class="em-letter" style="padding:24px 14px 0">${parts.map(p => p.html).join("")}</div>`), text: parts.map(p => p.text).filter(Boolean).join("\n\n") };
  },
});
