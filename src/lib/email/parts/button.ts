import { z } from "zod";
import { base, optionalUrl, text } from "../schema";
import { definePart, empty } from "./define";

/** The one main button. */
export const button = definePart(z.object({ ...base, type: z.literal("button"), label: text(60), url: optionalUrl }).strict())({
  type: "button",
  create: (id, c) => ({ id, type: "button", label: c("button"), url: "" }),
  fields: [["label", "text"], ["url", "url"]],
  summary: (block) => block.label,
  links: (block) => [{ label: block.label, url: block.url }],
  render(block, kit) {
    const btn = kit.button(block.label, block.url, "label", "center", true);
    return btn.html ? { html: kit.fullRow(`<div style="margin:${kit.afterCard() ? 6 : 20}px 0 4px">${btn.html}</div>`), text: btn.text } : empty;
  },
});
