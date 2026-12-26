import { z } from "zod";
import { avatarColors, base, text } from "../schema";
import { definePart, empty } from "./define";

/** A tinted box: words and, under them, a person (with a role) or where they come from. */
export const quote = definePart(z.object({ ...base, type: z.literal("quote"), text: text(600), cite: text(120), role: text(80).optional(), color: z.enum(avatarColors).optional() }).strict())({
  type: "quote",
  create: (id, c) => ({ id, type: "quote", text: c("text"), cite: c("cite") }),
  fields: [["text", "area"], ["cite", "text"], ["role", "text"], ["color", { select: avatarColors }]],
  summary: (block) => block.text,
  render(block, kit) {
    if (!block.text.trim() && !block.cite.trim()) return empty;
    const who = block.role?.trim() ? kit.person(block.cite, block.role, null, true, block.color, "cite") : kit.p(block.cite, kit.line(15, 20, 400, kit.muted), "em-muted", "cite");
    // The words are quoted, unless the writer already did or it is a question to the reader.
    const said = /^["“‘']/.test(block.text.trim()) || /\?$/.test(block.text.trim()) || !block.text.trim() ? block.text : `“${block.text}”`;
    return { html: kit.fullRow(kit.table(`<tr><td class="em-quote em-quote-pad" bgcolor="${kit.soft}" style="padding:34px 34px 28px;background:${kit.soft};border-radius:22px"><p class="em-ink em-quote-text"${kit.edit("text")} style="${kit.line(27, 36, 550, kit.ink, "letter-spacing:-0.022em;margin-bottom:18px")}">${kit.multiline(kit.editing ? block.text : said)}</p>${who}</td></tr>`, "", `margin:${kit.before === "title" ? 0 : kit.afterCard() ? 8 : 22}px 0 18px`)),
      text: `${kit.merge(said)}${block.cite ? ` - ${kit.merge(block.cite)}${block.role ? `, ${kit.merge(block.role)}` : ""}` : ""}` };
  },
});
