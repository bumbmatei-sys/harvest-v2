import { z } from "zod";
import { alt, avatarColors, base, optionalUrl, picture, text } from "../schema";
import { definePart, empty } from "./define";

/** Who the letter is from: their picture or initials, name and role. */
export const signoff = definePart(z.object({ ...base, type: z.literal("signoff"), name: text(80), role: text(80), imageUrl: optionalUrl, ...picture, alt, color: z.enum(avatarColors).optional() }).strict())({
  type: "signoff",
  create: (id, c) => ({ id, type: "signoff", name: c("name"), role: c("role"), imageUrl: "", alt: "" }),
  fields: [["name", "text"], ["role", "text"], ["imageUrl", "picture"], ["color", { select: avatarColors }]],
  summary: (block) => block.name,
  // The picture stands beside the name and is always sent with empty alt text, so nobody is asked to describe it.
  pictures: (block) => [{ ...block, decorative: true }],
  render(block, kit) {
    const inner = kit.person(block.name, block.role, kit.source(block.fileId, block.imageUrl), false, block.color);
    return inner ? { html: kit.fullRow(`<div class="em-letter" style="padding:0 14px 8px">${inner}</div>`), text: [kit.merge(block.name), kit.merge(block.role)].filter(Boolean).join(", ") } : empty;
  },
});
