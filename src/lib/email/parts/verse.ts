import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { alt, art, artIds, base, optionalUrl, picture, text } from "../schema";
import { definePart, empty } from "./define";

/** A verse on a landscape, as real text over a solid dark colour. `tall` opens an email with it, the words at the foot of the picture. */
export const verse = definePart(z.object({ ...base, type: z.literal("verse"), text: text(600), reference: text(80), imageUrl: optionalUrl, ...picture, alt, art, tall: z.boolean().optional() }).strict())({
  type: "verse",
  create: (id, c) => ({ id, type: "verse", text: c("text"), reference: c("cite"), imageUrl: "", alt: "", art: "verse" }),
  fields: [["text", "area"], ["reference", "text"], ["art", { select: artIds }], ["imageUrl", "picture"], ["tall", "switch"]],
  summary: (block) => block.text,
  pictures: (block) => [block],
  render(block, kit) {
    if (!block.text.trim() && !block.reference.trim()) return empty;
    const own = block.fileId || block.imageUrl ? kit.source(block.fileId, block.imageUrl) : null;
    // Two to four verses are set in smaller letters, on a box tall enough for Outlook, which does not let one grow. A short verse is as it always was.
    const length = block.text.length, long = length > 200, small = length > 400;
    const words = (size: number) => long
      ? kit.p(block.text, kit.line(small ? 24 : 30, small ? 32 : 38, 600, K.white, "letter-spacing:-0.02em;max-width:520px"), small ? "em-verse-long em-verse-longest" : "em-verse-long", "text")
      : kit.p(block.text, kit.line(size, Math.round(size * 1.12), 650, K.white, "letter-spacing:-0.035em;max-width:460px"), "em-verse", "text");
    const reference = kit.p(block.reference, kit.line(15.5, 22, 500, K.white), "", "reference");
    const table = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;
    const inner = block.tall
      ? table(`<tr><td class="em-verse-pad em-verse-tall" height="450" valign="bottom" style="height:450px;padding:0 36px 30px">${words(44)}<div style="padding-top:12px">${reference}</div></td></tr>`)
      : table(`<tr><td class="em-verse-pad em-verse-top" height="270" valign="top" style="height:270px;padding:38px 36px 0">${words(44)}</td></tr><tr><td class="em-verse-pad" valign="bottom" style="padding:0 36px 30px">${reference}</td></tr>`);
    // A ministry's own picture stands above the words, so they stay on their own dark colour whatever it shows.
    const landscape = !block.fileId && !block.imageUrl ? kit.asset(`${block.art ?? "verse"}.jpg`) : null;
    const top = own ? `<div style="margin:0 0 8px">${kit.image(kit.esc(own), kit.alt(block), 600, "", "border-radius:22px")}</div>` : "";
    return { html: kit.fullRow(`<div style="margin:${block.tall ? "0 0 14px" : `${kit.afterCard() ? 16 : 30}px 0 14px`}">${top}${kit.overPicture(landscape, small ? 680 : long ? 520 : block.tall ? 480 : 360, 22, kit.merge(block.text), inner, block.tall ? "em-verse-box-tall" : "em-verse-box")}</div>`),
      text: [`"${kit.merge(block.text)}"`, kit.merge(block.reference)].filter(Boolean).join(" - ") };
  },
});
