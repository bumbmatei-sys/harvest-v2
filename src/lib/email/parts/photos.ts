import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { alt, art, artIds, base, optionalUrl, picture, text } from "../schema";
import { definePart, empty } from "./define";

const photo = z.object({ imageUrl: optionalUrl, ...picture, alt, art }).strict();
/** One large photo and two small ones; the last can say how many more there are. */
export const photos = definePart(z.object({ ...base, type: z.literal("photos"), items: z.array(photo).max(3), more: text(6) }).strict())({
  type: "photos",
  create: (id) => ({ id, type: "photos", items: [{ imageUrl: "", alt: "", art: "wheat" as const }, { imageUrl: "", alt: "", art: "dunes" as const }, { imageUrl: "", alt: "", art: "hills" as const }], more: "" }),
  fields: [["more", "text"]],
  rows: { fields: [["art", { select: artIds }], ["imageUrl", "picture"]], max: 3, empty: { imageUrl: "", alt: "" } },
  summary: (block) => block.more,
  pictures: (block) => block.items,
  render(block, kit) {
    const found = block.items.map((item) => ({ item, url: kit.pictureOf(item) })).filter((entry) => entry.url);
    if (!found.length) return empty;
    const [first, ...rest] = found, more = kit.merge(block.more).trim();
    const image = (entry: (typeof found)[number], width: number, height: number, classes: string) =>
      kit.image(kit.esc(entry.url!), kit.alt(entry.item), width, `class="${classes}" height="${height}"`, `height:${height}px;object-fit:cover;border-radius:${width > 400 ? 20 : 16}px`);
    const small = (entry: (typeof found)[number], last: boolean) => last && more
      ? kit.overPicture(entry.url, 190, 16, kit.merge(entry.item.alt), `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="em-photo-small" height="190" align="center" valign="middle" style="height:190px;border-radius:16px;background:${K.dim};font-family:${kit.font};font-size:24px;font-weight:600;color:${K.white}">${kit.esc(more)}</td></tr></table>`, "em-photo-small")
      : image(entry, 296, 190, "em-photo-small");
    const below = rest.length ? `<div style="padding-top:8px">${kit.table(`<tr>${rest.map((entry, index) => `<td width="${Math.round(100 / rest.length)}%" valign="top" style="padding:0 ${index < rest.length - 1 ? 4 : 0}px 0 ${index ? 4 : 0}px">${small(entry, index === rest.length - 1)}</td>`).join("")}</tr>`)}</div>` : "";
    return { html: kit.fullRow(`<div style="margin:12px 0 0">${image(first!, 600, 300, "em-photo-big")}${below}</div>`),
      text: found.map((entry) => entry.item.alt.trim() && !entry.item.decorative ? `[${kit.merge(entry.item.alt)}]` : "").filter(Boolean).join(" ") };
  },
});
