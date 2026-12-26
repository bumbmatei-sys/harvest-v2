/** The blocks picked from what the ministry already has (drawings "more-blocks"): Course, PDF or ebook, Community and Bible readings. What is picked is
 *  copied into the block, so the email keeps saying what it said, and every word can still be changed. A part nobody filled in is not sent. */
import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { alt, art, base, optionalUrl, picture, text } from "../schema";
import type { EmailKit, Part } from "../kit";
import { definePart, empty, type Field } from "./define";

const offer = { ...base, kicker: text(40), title: text(120), line: text(200), buttonLabel: text(60), url: optionalUrl, imageUrl: optionalUrl, ...picture, alt, art };
type Offer = { kicker: string; title: string; line: string; buttonLabel: string; url: string; imageUrl: string; fileId?: string; decorative?: boolean; alt: string; art?: z.infer<typeof art> };
const fields: Field[] = [["imageUrl", "picture"], ["art", { select: ["hills", "wheat", "growth", "fields"] }], ["kicker", "text"], ["title", "text"], ["line", "text"], ["buttonLabel", "text"], ["url", "url"]];
const plain = (kit: EmailKit, block: Offer, href: string | null) => [kit.merge(block.kicker), kit.merge(block.title), kit.merge(block.line), href ? `${kit.merge(block.buttonLabel)}: ${href}` : ""].filter((word) => word.trim()).join("\n");

/** A picture with its kind on it, the name, one line and the button. */
function card(block: Offer, kit: EmailKit): Part {
  if (!block.title.trim()) return empty;
  const url = kit.pictureOf(block), button = kit.button(block.buttonLabel, block.url, "buttonLabel");
  const badge = block.kicker.trim() ? `<span class="em-card" style="display:inline-block;padding:3px 13px;border-radius:99px;background:${K.white};font-family:${kit.font};font-size:13.5px;line-height:22px;font-weight:600;color:${kit.ink}"><span class="em-ink"${kit.edit("kicker")}>${kit.esc(block.kicker)}</span></span>` : "&nbsp;";
  const top = url ? kit.overPicture(url, 190, 0, block.decorative ? "" : kit.merge(block.alt), `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="190" valign="top" style="height:190px;padding:14px 0 0 14px">${badge}</td></tr></table>`, "em-pic") : "";
  const words = `<h3 class="em-ink"${kit.edit("title")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em")}">${kit.esc(block.title)}</h3>${kit.p(block.line, kit.line(16.5, 24, 400, kit.muted, "margin-top:4px"), "em-muted", "line")}${button.html ? `<div style="padding-top:16px">${button.html}</div>` : ""}`;
  return { html: kit.card(`${top}<div class="em-in" style="padding:20px 20px 20px">${words}</div>`), text: plain(kit, block, kit.link(block.url)) };
}

const offerPart = <T extends "course" | "community">(type: T, picture: "hills" | "wheat") => definePart(z.object({ ...offer, type: z.literal(type) }).strict())({
  type,
  create: (id, c) => ({ id, type, kicker: c(`${type}Badge`), title: "", line: "", buttonLabel: c(`${type}Button`), url: "", imageUrl: "", alt: "", art: picture }) as never,
  fields,
  summary: (block) => (block as Offer).title,
  pictures: (block) => [block as Offer],
  links: (block) => [{ label: (block as Offer).buttonLabel, url: (block as Offer).url }],
  render: (block, kit) => card(block as Offer, kit),
});
export const course = offerPart("course", "hills");
export const community = offerPart("community", "wheat");

/** A small cover beside the name, with a link instead of a button. The file is opened on the ministry's page, never attached. */
export const ebook = definePart(z.object({ ...offer, type: z.literal("ebook") }).strict())({
  type: "ebook",
  create: (id, c) => ({ id, type: "ebook", kicker: c("ebookBadge"), title: "", line: "", buttonLabel: c("ebookButton"), url: "", imageUrl: "", alt: "", art: "growth" }),
  fields,
  summary: (block) => block.title,
  pictures: (block) => [block],
  links: (block) => [{ label: block.buttonLabel, url: block.url }],
  render(block, kit) {
    if (!block.title.trim()) return empty;
    const url = kit.pictureOf(block), href = kit.link(block.url), label = kit.merge(block.buttonLabel).trim();
    const cover = url ? `<td width="134" valign="middle" style="width:134px;padding:20px 0 20px 20px"><img src="${kit.esc(url)}" alt="${kit.alt(block)}" width="112" height="158" style="display:block;width:112px;height:158px;object-fit:cover;border:0;border-radius:8px;aspect-ratio:auto"></td>` : "";
    const link = label && (href || kit.editing) ? `<p style="margin:12px 0 0;font-family:${kit.font};font-size:15.5px;line-height:22px;font-weight:600"><a href="${kit.esc(href ?? "https://example.invalid/")}" target="_blank" class="em-brand"${kit.edit("buttonLabel")} style="color:${kit.colorText};text-decoration:none">${kit.esc(block.buttonLabel)}</a></p>` : "";
    const words = `${block.kicker.trim() ? `<p class="em-brand"${kit.edit("kicker")} style="${kit.line(14, 20, 600, kit.colorText)}">${kit.esc(block.kicker)}</p>` : ""}<h3 class="em-ink"${kit.edit("title")} style="${kit.line(21, 26, 700, kit.ink, "letter-spacing:-0.025em;margin-top:2px")}">${kit.esc(block.title)}</h3>${kit.p(block.line, kit.line(15, 22, 400, kit.muted, "margin-top:4px"), "em-muted", "line")}${link}`;
    return { html: kit.card(kit.table(`<tr>${cover}<td valign="middle" style="padding:20px">${words}</td></tr>`)), text: plain(kit, block, href) };
  },
});

const reading = z.object({ day: text(3), passage: text(60) }).strict();
export const readings = definePart(z.object({ ...base, type: z.literal("readings"), heading: text(120), items: z.array(reading).max(7), buttonLabel: text(60), url: optionalUrl }).strict())({
  type: "readings",
  create: (id, c) => ({ id, type: "readings", heading: c("readingsHeading"), items: [{ day: "", passage: "" }, { day: "", passage: "" }, { day: "", passage: "" }], buttonLabel: c("readingsButton"), url: "" }),
  fields: [["heading", "text"], ["buttonLabel", "text"], ["url", "url"]],
  rows: { fields: [["day", "text"], ["passage", "text"]], max: 7, empty: { day: "", passage: "" } },
  summary: (block) => block.heading,
  links: (block) => [{ label: block.buttonLabel, url: block.url }],
  render(block, kit) {
    const items = block.items.map((item, at) => ({ item, at })).filter(({ item }) => item.passage.trim());
    if (!items.length) return empty;
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:10px")}">${kit.esc(block.heading)}</h3>` : "";
    const rows = items.map(({ item, at }) => `<tr><td width="48" valign="middle" style="width:48px;padding:8px 0">${item.day.trim() ? kit.circle(34, kit.soft, kit.colorText, kit.merge(item.day), "em-soft") : ""}</td><td valign="middle" style="padding:8px 0"><p class="em-ink"${kit.edit(`items.${at}.passage`)} style="${kit.line(16.5, 22, 400)}">${kit.esc(item.passage)}</p></td></tr>`).join("");
    const button = kit.button(block.buttonLabel, block.url, "buttonLabel"), href = kit.link(block.url);
    return { html: kit.card(`<div class="em-in" style="padding:24px 20px 20px">${heading}${kit.table(rows)}${button.html ? `<div style="padding-top:14px">${button.html}</div>` : ""}</div>`),
      text: [kit.merge(block.heading), ...items.map(({ item }) => `${kit.merge(item.day)} ${kit.merge(item.passage)}`.trim()), href ? `${kit.merge(block.buttonLabel)}: ${href}` : ""].filter(Boolean).join("\n") };
  },
});
