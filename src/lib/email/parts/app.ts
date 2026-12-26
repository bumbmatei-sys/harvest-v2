/** The blocks picked from what the ministry already has (drawings "more-blocks"): Course, PDF or ebook, Community and Bible readings. What is picked is
 *  copied into the block, so the email keeps saying what it said, and every word can still be changed. A part nobody filled in is not sent. */
import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { rowIconFiles } from "../rows";
import { alt, art, base, optionalUrl, picture, text } from "../schema";
import type { EmailKit, Part } from "../kit";
import { definePart, empty, type Field } from "./define";

/** A card without a button is fine, so a link is checked only where an address was given. */
const linked = (label: string, url: string) => url ? [{ label, url }] : [];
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

const offerPart = <T extends "course" | "community" | "live">(type: T, picture: "hills" | "wheat" | "growth") => definePart(z.object({ ...offer, type: z.literal(type) }).strict())({
  type,
  create: (id, c) => ({ id, type, kicker: c(`${type}Badge`), title: "", line: "", buttonLabel: c(`${type}Button`), url: "", imageUrl: "", alt: "", art: picture }) as never,
  fields,
  summary: (block) => (block as Offer).title,
  pictures: (block) => [block as Offer],
  links: (block) => linked((block as Offer).buttonLabel, (block as Offer).url),
  render: (block, kit) => card(block as Offer, kit),
});
export const course = offerPart("course", "hills");
export const community = offerPart("community", "wheat");
/** A service or stream to watch: its event page, or the address the ministry typed. */
export const live = offerPart("live", "growth");

/** A small cover beside the name, with a link instead of a button. The file is opened on the ministry's page, never attached. */
export const ebook = definePart(z.object({ ...offer, type: z.literal("ebook") }).strict())({
  type: "ebook",
  create: (id, c) => ({ id, type: "ebook", kicker: c("ebookBadge"), title: "", line: "", buttonLabel: c("ebookButton"), url: "", imageUrl: "", alt: "", art: "growth" }),
  fields,
  summary: (block) => block.title,
  pictures: (block) => [block],
  links: (block) => linked(block.buttonLabel, block.url),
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
  links: (block) => linked(block.buttonLabel, block.url),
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

const tile = (kit: EmailKit, inner: string, width: number, height: number, radius: number) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="em-fill" align="center" valign="middle" width="${width}" height="${height}" bgcolor="${kit.fill}" style="width:${width}px;height:${height}px;border-radius:${radius}px;background:${kit.fill};color:${K.white};font-family:${kit.font};font-weight:600;text-align:center">${inner}</td></tr></table>`;
const titled = (kit: EmailKit, title: string, line: string, size: number) => `<h3 class="em-ink"${kit.edit("title")} style="${kit.line(size, size + 5, 700, kit.ink, "letter-spacing:-0.02em")}">${kit.esc(title)}</h3>${kit.p(line, kit.line(15, 21, 400, kit.muted, "margin-top:2px"), "em-muted", "line")}`;
/** A link in words under a title; without a secure address a sent email has none. */
function wordLink(kit: EmailKit, label: string, url: string) {
  const href = kit.link(url);
  return kit.merge(label).trim() && (href || kit.editing) ? `<p style="margin:12px 0 0;font-family:${kit.font};font-size:15.5px;line-height:22px;font-weight:600"><a href="${kit.esc(href ?? "https://example.invalid/")}" target="_blank" class="em-brand"${kit.edit("buttonLabel")} style="color:${kit.colorText};text-decoration:none">${kit.esc(label)}</a></p>` : "";
}
const lines = (kit: EmailKit, words: string[], label: string, url: string) => [...words.map((word) => kit.merge(word)), kit.link(url) ? `${kit.merge(label)}: ${kit.link(url)}` : ""].filter((word) => word.trim()).join("\n");

const dated = { ...base, month: text(20), day: text(4), weekday: text(20), title: text(120), line: text(200), buttonLabel: text(60), url: optionalUrl };
const dateFields: Field[] = [["month", "text"], ["day", "text"], ["weekday", "text"], ["title", "text"], ["line", "text"], ["buttonLabel", "text"], ["url", "url"]];
const blank = { month: "", day: "", weekday: "", title: "", line: "", url: "" };

/** A large date beside what happens then. */
export const saveDate = definePart(z.object({ ...dated, type: z.literal("saveDate") }).strict())({
  type: "saveDate",
  create: (id, c) => ({ id, type: "saveDate", ...blank, buttonLabel: c("saveDateButton") }),
  fields: dateFields,
  summary: (block) => block.title,
  links: (block) => linked(block.buttonLabel, block.url),
  render(block, kit) {
    if (!block.title.trim()) return empty;
    const small = (field: "month" | "weekday") => `<div${kit.edit(field)} style="font-size:14px;line-height:20px">${kit.esc(block[field])}</div>`;
    const date = tile(kit, `${small("month")}<div${kit.edit("day")} style="font-size:54px;line-height:60px;font-weight:700">${kit.esc(block.day)}</div>${small("weekday")}`, 122, 138, 16);
    return { html: kit.card(kit.table(`<tr><td width="136" valign="middle" style="width:136px;padding:14px 0 14px 14px">${date}</td><td valign="middle" style="padding:18px 20px">${titled(kit, block.title, block.line, 21)}${wordLink(kit, block.buttonLabel, block.url)}</td></tr>`)),
      text: lines(kit, [[block.weekday, block.month, block.day].filter((word) => word.trim()).join(" "), block.title, block.line], block.buttonLabel, block.url) };
  },
});

/** An event with its picture and the two answers the app has. A tap opens the event page with that answer ready; the person confirms there, since
 *  mail programs open links by themselves. An address that is not an event page gets the first button only. */
export const coming = definePart(z.object({ ...dated, type: z.literal("coming"), declineLabel: text(60), imageUrl: optionalUrl, ...picture, alt, art }).strict())({
  type: "coming",
  create: (id, c) => ({ id, type: "coming", ...blank, buttonLabel: c("comingButton"), declineLabel: c("declineButton"), imageUrl: "", alt: "", art: "wheat" }),
  fields: [["imageUrl", "picture"], ["art", { select: ["wheat", "hills"] }], ["day", "text"], ["weekday", "text"], ["title", "text"], ["line", "text"], ["buttonLabel", "text"], ["declineLabel", "text"], ["url", "url"]],
  summary: (block) => block.title,
  pictures: (block) => [block],
  links: (block) => linked(block.buttonLabel, block.url),
  render(block, kit) {
    if (!block.title.trim()) return empty;
    const url = kit.pictureOf(block), eventPage = /\/events\/[^/?#]+\/?$/.test(block.url), answer = (word: string) => eventPage ? `${block.url}?answer=${word}` : block.url;
    const going = kit.button(block.buttonLabel, answer("going"), "buttonLabel");
    const not = eventPage ? kit.button(block.declineLabel, answer("not-going"), "declineLabel") : empty;
    const buttons = [going.html, not.html].filter(Boolean).map((html) => `<div style="padding-top:12px">${html}</div>`).join("");
    const top = url ? `<img src="${kit.esc(url)}" alt="${kit.alt(block)}" width="600" height="190" style="display:block;width:100%;height:190px;object-fit:cover;border:0;border-radius:22px 22px 0 0;aspect-ratio:auto">` : "";
    const date = block.day.trim() ? `<td width="62" valign="top" style="width:62px">${tile(kit, `<div${kit.edit("weekday")} style="font-size:12px;line-height:14px;text-transform:uppercase">${kit.esc(block.weekday)}</div><div${kit.edit("day")} style="font-size:22px;line-height:26px;font-weight:700">${kit.esc(block.day)}</div>`, 48, 52, 12)}</td>` : "";
    return { html: kit.card(`${top}<div class="em-in" style="padding:18px 20px 20px">${kit.table(`<tr>${date}<td valign="middle">${titled(kit, block.title, block.line, 17)}</td></tr>`)}${buttons}</div>`),
      text: [lines(kit, [[block.weekday, block.day].filter((word) => word.trim()).join(" "), block.title, block.line], block.buttonLabel, block.url ? answer("going") : ""),
        eventPage && kit.link(answer("not-going")) ? `${kit.merge(block.declineLabel)}: ${kit.link(answer("not-going"))}` : ""].filter(Boolean).join("\n") };
  },
});

/** Where the ministry meets, with a way there. Mail programs show no live map, so it is a card with the address. */
export const place = definePart(z.object({ ...base, type: z.literal("place"), title: text(120), line: text(200), buttonLabel: text(60), url: optionalUrl }).strict())({
  type: "place",
  create: (id, c) => ({ id, type: "place", title: "", line: "", buttonLabel: c("placeButton"), url: "" }),
  fields: [["title", "text"], ["line", "text"], ["buttonLabel", "text"], ["url", "url"]],
  summary: (block) => block.title,
  links: (block) => linked(block.buttonLabel, block.url),
  render(block, kit) {
    if (!block.title.trim() && !block.line.trim()) return empty;
    return { html: kit.card(`<div class="em-in" style="padding:20px 20px">${titled(kit, block.title, block.line, 17)}${wordLink(kit, block.buttonLabel, block.url)}</div>`),
      text: lines(kit, [block.title, block.line], block.buttonLabel, block.url) };
  },
});

const task = z.object({ title: text(80), detail: text(80) }).strict();
/** Where hands are needed. The button leads to a form of the ministry's or an address it typed; without one there is no button. */
export const serve = definePart(z.object({ ...base, type: z.literal("serve"), heading: text(120), items: z.array(task).max(4), buttonLabel: text(60), url: optionalUrl }).strict())({
  type: "serve",
  create: (id, c) => ({ id, type: "serve", heading: c("serveHeading"), items: [{ title: "", detail: "" }, { title: "", detail: "" }], buttonLabel: c("serveButton"), url: "" }),
  fields: [["heading", "text"], ["buttonLabel", "text"], ["url", "url"]],
  rows: { fields: [["title", "text"], ["detail", "text"]], max: 4, empty: { title: "", detail: "" } },
  summary: (block) => block.heading,
  links: (block) => linked(block.buttonLabel, block.url),
  render(block, kit) {
    const items = block.items.map((item, at) => ({ item, at })).filter(({ item }) => item.title.trim());
    if (!items.length) return empty;
    const glyph = kit.asset(rowIconFiles.people);
    const mark = tile(kit, glyph ? `<img src="${kit.esc(glyph)}" alt="" width="24" height="24" style="display:inline-block;width:24px;height:24px;border:0">` : "", 48, 52, 12);
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:12px")}">${kit.esc(block.heading)}</h3>` : "";
    const rows = items.map(({ item, at }) => `<tr><td width="62" valign="middle" style="width:62px;padding:8px 0">${mark}</td><td valign="middle" style="padding:8px 0"><p class="em-ink"${kit.edit(`items.${at}.title`)} style="${kit.line(16.5, 22, 600)}">${kit.esc(item.title)}</p>${kit.p(item.detail, kit.line(14.5, 20, 400, kit.muted), "em-muted", `items.${at}.detail`)}</td></tr>`).join("");
    const button = block.url || kit.editing ? kit.button(block.buttonLabel, block.url, "buttonLabel") : empty;
    return { html: kit.card(`<div class="em-in" style="padding:24px 20px 20px">${heading}${kit.table(rows)}${button.html ? `<div style="padding-top:12px">${button.html}</div>` : ""}</div>`),
      text: lines(kit, [block.heading, ...items.map(({ item }) => [item.title, item.detail].filter((word) => word.trim()).join(": "))], block.buttonLabel, block.url) };
  },
});

/** A question of one of the ministry's forms. The answers are shown, not tapped: the form cannot be opened with one chosen. */
export const question = definePart(z.object({ ...base, type: z.literal("question"), heading: text(120), items: z.array(text(60)).max(4), buttonLabel: text(60), url: optionalUrl }).strict())({
  type: "question",
  create: (id, c) => ({ id, type: "question", heading: "", items: ["", ""], buttonLabel: c("questionButton"), url: "" }),
  fields: [["heading", "text"], ["buttonLabel", "text"], ["url", "url"]],
  rows: { fields: [["value", "text"]], max: 4, empty: "" },
  summary: (block) => block.heading,
  links: (block) => linked(block.buttonLabel, block.url),
  render(block, kit) {
    if (!block.heading.trim()) return empty;
    const answers = block.items.filter((item) => item.trim());
    const rows = answers.map((item) => `<tr><td class="em-soft" align="center" bgcolor="${kit.soft}" style="background:${kit.soft};border-radius:25px;padding:14px 16px"><p class="em-brand" style="${kit.line(16, 22, 600, kit.colorText)}">${kit.esc(item)}</p></td></tr><tr><td height="8" style="height:8px;font-size:0;line-height:0">&nbsp;</td></tr>`).join("");
    const button = kit.button(block.buttonLabel, block.url, "buttonLabel");
    return { html: kit.card(`<div class="em-in" style="padding:22px 22px 20px"><h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:14px")}">${kit.esc(block.heading)}</h3>${answers.length ? kit.table(rows) : ""}${button.html ? `<div style="padding-top:6px">${button.html}</div>` : ""}</div>`),
      text: lines(kit, [block.heading, ...answers.map((item) => `- ${item}`)], block.buttonLabel, block.url) };
  },
});
