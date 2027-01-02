import { z } from "zod";
import { artIds, base, row, rowColors, rowFronts, rowIcons, rowPictures, type Row } from "../schema";
import { definePart, empty, type Field } from "./define";
import { emailColors as K } from "../email-theme-registry";

const items = z.array(row).max(8);
const summary = (rows: readonly Row[]) => rows.map((item) => item.title).join(", ");
const rowSettings: Field[] = [["front", { select: rowFronts }], ["date", "date"], ["day", "text"], ["icon", { select: rowIcons }], ["color", { select: rowColors }], ["art", { select: artIds }], ["imageUrl", "picture"], ["title", "text"], ["detail", "text"], ["url", "url"]];

/** The four list blocks share one row, so any of them can carry a date, an icon, a picture or nothing in front; they differ in what a new row starts as. */
function list<const T extends string>(type: T, start: (c: (key: string) => string) => Row, arrows: boolean) {
  return definePart(z.object({ ...base, type: z.literal(type), items }).strict())({
    type,
    create: (id, c) => ({ id, type, items: [start(c)] }),
    fields: [],
    rows: { fields: rowSettings, max: 8, empty: start(() => "") },
    summary: (block) => summary(block.items as Row[]),
    pictures: (block) => rowPictures(block.items as Row[]),
    render: (block, kit) => kit.rows(block.items as Row[], arrows),
  });
}
export const events = list("events", (c) => ({ front: "date", day: c("day"), title: c("title"), detail: c("detail"), url: "" }), true);
export const facts = list("facts", (c) => ({ front: "icon", icon: "pin", color: "teal", title: c("title"), detail: c("detail"), url: "" }), true);
export const articles = list("articles", (c) => ({ front: "picture", art: "thumb-growth", title: c("title"), detail: c("caption"), url: "" }), false);

/** Plain rows (prayer requests, points to keep): one card, a line between each. */
export const prayer = definePart(z.object({ ...base, type: z.literal("prayer"), items }).strict())({
  type: "prayer",
  create: (id, c) => ({ id, type: "prayer", items: [{ front: "none", title: c("text") }] }),
  fields: [],
  rows: { fields: rowSettings, max: 8, empty: { front: "none", title: "" } satisfies Row },
  summary: (block) => summary(block.items),
  pictures: (block) => rowPictures(block.items),
  render(block, kit) {
    // With anything in front of them they are drawn as any other rows.
    if (block.items.some((item) => item.front !== "none" || item.detail?.trim() || item.url)) return kit.rows(block.items, true);
    const items = block.items.filter((item) => item.title.trim());
    if (!items.length) return empty;
    const rule = `<tr><td style="padding:0 18px;font-size:0;line-height:0">${kit.table(`<tr><td class="em-rule" style="border-top:1px solid ${K.line};font-size:0;line-height:0;height:1px">&nbsp;</td></tr>`)}</td></tr>`;
    return { html: kit.card(kit.table(items.map((item, index) => `${index ? rule : ""}<tr><td style="padding:15px 18px">${kit.p(item.title, kit.line(16.5, 24), "em-ink", `items.${block.items.indexOf(item)}.title`)}</td></tr>`).join(""))),
      text: items.map((item) => `- ${kit.merge(item.title)}`).join("\n") };
  },
});
