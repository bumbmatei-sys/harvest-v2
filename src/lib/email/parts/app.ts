/** The blocks picked from what the ministry already has (drawings "more-blocks"): Course, PDF or ebook, Community and Bible readings. What is picked is
 *  copied into the block, so the email keeps saying what it said, and every word can still be changed. A part nobody filled in is not sent. */
import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { rowColours, rowIconFiles } from "../rows";
import { alt, art, base, optionalUrl, picture, rowIcons, text } from "../schema";
import type { EmailKit, Part } from "../kit";
import { onColor } from "../colour";
import { definePart, empty, type Field } from "./define";

/** A card without a button is fine, so a link is checked only where an address was given. */
const linked = (label: string, url: string) => url ? [{ label, url }] : [];
const offer = { ...base, kicker: text(40), title: text(120), line: text(200), buttonLabel: text(60), url: optionalUrl, imageUrl: optionalUrl, ...picture, alt, art };
type Offer = { kicker: string; title: string; line: string; buttonLabel: string; url: string; imageUrl: string; fileId?: string; decorative?: boolean; alt: string; art?: z.infer<typeof art> };
const fields: Field[] = [["imageUrl", "picture"], ["art", { select: ["hills", "wheat", "growth", "fields"] }], ["kicker", "text"], ["title", "text"], ["line", "text"], ["buttonLabel", "text"], ["url", "url"]];
const plain = (kit: EmailKit, block: Offer, href: string | null) => [kit.merge(block.kicker), kit.merge(block.title), kit.merge(block.line), href ? `${kit.merge(block.buttonLabel)}: ${href}` : ""].filter((word) => word.trim()).join("\n");

/** Over a service's picture: the red "Live" mark and the round play button, which opens the same address as the button below. */
function liveFace(block: Offer, kit: EmailKit) {
  const mark = block.kicker.trim() ? `<span style="display:inline-block;padding:5px 13px 5px 11px;border-radius:99px;background:${K.day};font-family:${kit.font};font-size:13.5px;line-height:20px;font-weight:600;color:${K.white}">&#x25C9;&nbsp;<span${kit.edit("kicker")}>${kit.esc(block.kicker)}</span></span>` : "&nbsp;";
  const play = `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;border-radius:32px;background:${K.playMark};color:${K.ink};font-family:Arial,sans-serif;font-size:24px;line-height:64px;text-align:center">&#x25B6;&#xFE0E;</td></tr></table>`;
  const href = kit.link(block.url);
  const row = (height: number, style: string, html: string) => `<tr><td height="${height}" ${style}>${html}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${row(48, 'valign="bottom" style="height:48px;padding:0 0 0 14px"', mark)}`
    + row(94, 'align="center" valign="middle" style="height:94px"', href ? `<a href="${kit.esc(href)}" target="_blank" aria-label="${kit.esc(block.buttonLabel)}" style="display:block;text-decoration:none">${play}</a>` : play)
    + `${row(48, 'style="height:48px;font-size:0;line-height:0"', "&nbsp;")}</table>`;
}

/** A picture with its kind on it, the name, one line and the button. */
function card(block: Offer, kit: EmailKit, live = false): Part {
  if (!block.title.trim()) return empty;
  const url = kit.pictureOf(block), button = kit.button(block.buttonLabel, block.url, "buttonLabel");
  const badge = block.kicker.trim() ? `<span${kit.edit("kicker")} style="display:inline-block;padding:3px 13px;border-radius:99px;background:${K.white};font-family:${kit.font};font-size:13.5px;line-height:22px;font-weight:600;color:${K.ink}">${kit.esc(block.kicker)}</span>` : "&nbsp;";
  const inner = live ? liveFace(block, kit) : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="190" valign="top" style="height:190px;padding:14px 0 0 14px">${badge}</td></tr></table>`;
  const top = url ? kit.overPicture(url, 190, 0, block.decorative ? "" : kit.merge(block.alt), inner, live ? "em-live" : "em-top") : "";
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
  render: (block, kit) => card(block as Offer, kit, type === "live"),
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
    const cover = url ? `<td width="112" valign="middle" style="width:112px;padding:20px 0 20px 20px"><img src="${kit.esc(url)}" alt="${kit.alt(block)}" width="112" height="158" style="display:block;width:112px;height:158px;object-fit:cover;border:0;border-radius:5px 10px 10px 5px;aspect-ratio:auto"></td>` : "";
    const link = label && (href || kit.editing) ? `<p style="margin:13px 0 0;font-family:${kit.font};font-size:15.5px;line-height:22px;font-weight:600"><a href="${kit.esc(href ?? "https://example.invalid/")}" target="_blank" class="em-brand"${kit.edit("buttonLabel")} style="color:${kit.colorText};text-decoration:none">${kit.esc(block.buttonLabel)}</a></p>` : "";
    const words = `${block.kicker.trim() ? `<p class="em-brand"${kit.edit("kicker")} style="${kit.line(14, 20, 600, kit.colorText)}">${kit.esc(block.kicker)}</p>` : ""}<h3 class="em-ink"${kit.edit("title")} style="${kit.line(21, 26, 700, kit.ink, "letter-spacing:-0.025em;margin-top:3px")}">${kit.esc(block.title)}</h3>${kit.p(block.line, kit.line(15.5, 22, 400, kit.muted, "margin-top:5px"), "em-muted", "line")}${link}`;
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
    const rows = items.map(({ item, at }) => `<tr><td width="48" valign="middle" style="width:48px;padding:8px 0">${item.day.trim() ? kit.circle(34, kit.soft, kit.colorText, kit.merge(item.day), "em-soft em-onsoft") : ""}</td><td valign="middle" style="padding:8px 0"><p class="em-ink"${kit.edit(`items.${at}.passage`)} style="${kit.line(16.5, 22, 400)}">${kit.esc(item.passage)}</p></td></tr>`).join("");
    const button = kit.button(block.buttonLabel, block.url, "buttonLabel"), href = kit.link(block.url);
    return { html: kit.card(`<div class="em-in" style="padding:24px 20px 20px">${heading}${kit.table(rows)}${button.html ? `<div style="padding-top:14px">${button.html}</div>` : ""}</div>`),
      text: [kit.merge(block.heading), ...items.map(({ item }) => `${kit.merge(item.day)} ${kit.merge(item.passage)}`.trim()), href ? `${kit.merge(block.buttonLabel)}: ${href}` : ""].filter(Boolean).join("\n") };
  },
});

/** A square of one colour with words or a glyph on it. Without a colour of its own it takes the ministry's, which deepens at night. */
const tile = (kit: EmailKit, inner: string, width: number, height: number, radius: number, colour?: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td${colour ? "" : ' class="em-fill"'} align="center" valign="middle" width="${width}" height="${height}" bgcolor="${colour ?? kit.fill}" style="width:${width}px;height:${height}px;border-radius:${radius}px;background:${colour ?? kit.fill};color:${K.white};font-family:${kit.font};font-weight:600;text-align:center">${inner}</td></tr></table>`;
const titled = (kit: EmailKit, title: string, line: string, size: number, gap = 2) => `<h3 class="em-ink"${kit.edit("title")} style="${kit.line(size, size + 5, 700, kit.ink, "letter-spacing:-0.02em")}">${kit.esc(title)}</h3>${kit.p(line, kit.line(15, 21, 400, kit.muted, "margin-top:2px"), "em-muted", "line")}`.replace("margin-top:2px", `margin-top:${gap}px`);
/** A link in words under a title; without a secure address a sent email has none. */
function wordLink(kit: EmailKit, label: string, url: string, mark = "") {
  const href = kit.link(url);
  return kit.merge(label).trim() && (href || kit.editing) ? `<p style="margin:13px 0 0;font-family:${kit.font};font-size:15.5px;line-height:22px;font-weight:600"><a href="${kit.esc(href ?? "https://example.invalid/")}" target="_blank" class="em-brand" style="color:${kit.colorText};text-decoration:none">${mark}<span${kit.edit("buttonLabel")}>${kit.esc(label)}</span></a></p>` : "";
}
/** A small calendar drawn with borders, so that it takes the colour of the words beside it (a hosted picture cannot). */
const calendarMark = '<span style="display:inline-block;width:12px;height:9px;margin-right:8px;vertical-align:middle;border-style:solid;border-width:4px 2px 2px;border-radius:3px;font-size:0;line-height:0">&nbsp;</span>';
const lines = (kit: EmailKit, words: string[], label: string, url: string) => [...words.map((word) => kit.merge(word)), kit.link(url) && kit.merge(label).trim() ? `${kit.merge(label)}: ${kit.link(url)}` : ""].filter((word) => word.trim()).join("\n");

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
    return { html: kit.card(kit.table(`<tr><td width="122" valign="middle" style="width:122px;padding:14px 0 14px 14px">${date}</td><td valign="middle" style="padding:18px 20px">${titled(kit, block.title, block.line, 21, 5)}${wordLink(kit, block.buttonLabel, block.url, calendarMark)}</td></tr>`)),
      text: lines(kit, [[block.weekday, block.month, block.day].filter((word) => word.trim()).join(" "), block.title, block.line], block.buttonLabel, block.url) };
  },
});

/** One of the two answers: solid for yes, pale for no. In the editor it shows as soon as it has words. */
function pill(kit: EmailKit, label: string, url: string, field: string, solid: boolean) {
  const href = kit.link(url) ?? (kit.editing ? "https://example.invalid/" : null);
  if (!href || !kit.merge(label).trim()) return "";
  const background = solid ? kit.fill : kit.soft;
  return kit.table(`<tr><td class="${solid ? "em-button" : "em-soft"}" align="center" bgcolor="${background}" style="background:${background};border-radius:23px"><a href="${kit.esc(href)}" target="_blank" class="${solid ? "em-onfill" : "em-onsoft"}"${kit.edit(field)} style="display:block;padding:12px 8px;font-family:${kit.font};font-size:15.5px;line-height:22px;font-weight:600;color:${solid ? onColor(kit.fill) : kit.colorText};text-decoration:none">${kit.esc(label)}</a></td></tr>`);
}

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
    const pills = [pill(kit, block.buttonLabel, answer("going"), "buttonLabel", true), eventPage ? pill(kit, block.declineLabel, answer("not-going"), "declineLabel", false) : ""].filter(Boolean);
    const buttons = pills.length ? `<div style="padding-top:18px">${kit.table(`<tr>${pills.map((cell, index) => `<td width="${Math.round(100 / pills.length)}%" valign="top" style="padding:0 ${index < pills.length - 1 ? 4 : 0}px 0 ${index ? 4 : 0}px">${cell}</td>`).join("")}</tr>`)}</div>` : "";
    const top = url ? `<img src="${kit.esc(url)}" alt="${kit.alt(block)}" width="600" height="190" style="display:block;width:100%;height:190px;object-fit:cover;border:0;border-radius:22px 22px 0 0;aspect-ratio:auto">` : "";
    const date = block.day.trim() ? `<td width="62" valign="top" style="width:62px">${tile(kit, `<div${kit.edit("weekday")} style="font-size:12px;line-height:14px;text-transform:uppercase">${kit.esc(block.weekday)}</div><div${kit.edit("day")} style="font-size:22px;line-height:26px;font-weight:700">${kit.esc(block.day)}</div>`, 48, 52, 12, K.day)}</td>` : "";
    return { html: kit.card(`${top}<div class="em-in" style="padding:18px 20px 20px">${kit.table(`<tr>${date}<td valign="middle">${titled(kit, block.title, block.line, 17)}</td></tr>`)}${buttons}</div>`),
      text: [lines(kit, [[block.weekday, block.day].filter((word) => word.trim()).join(" "), block.title, block.line], block.buttonLabel, block.url ? answer("going") : ""),
        eventPage && kit.link(answer("not-going")) && kit.merge(block.declineLabel).trim() ? `${kit.merge(block.declineLabel)}: ${kit.link(answer("not-going"))}` : ""].filter(Boolean).join("\n") };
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
    const href = kit.link(block.url) ?? (kit.editing ? "https://example.invalid/" : null), label = kit.merge(block.buttonLabel).trim();
    const way = href && label ? `<td width="1" valign="middle" style="padding:0 0 0 14px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="em-soft" bgcolor="${kit.soft}" style="background:${kit.soft};border-radius:22px;white-space:nowrap"><a href="${kit.esc(href)}" target="_blank" class="em-onsoft"${kit.edit("buttonLabel")} style="display:block;padding:11px 17px;font-family:${kit.font};font-size:15px;line-height:22px;font-weight:600;color:${kit.colorText};text-decoration:none;white-space:nowrap">${kit.esc(block.buttonLabel)}</a></td></tr></table></td>` : "";
    return { html: kit.card(`<div class="em-in" style="padding:16px 16px">${kit.table(`<tr><td valign="middle">${titled(kit, block.title, block.line, 17)}</td>${way}</tr>`)}</div>`),
      text: lines(kit, [block.title, block.line], block.buttonLabel, block.url) };
  },
});

/** The tiles the tasks take in turn, so that they can be told apart. */
const serveMarks = [["bowl", "orange"], ["person", "blue"], ["people", "green"], ["heart", "violet"]] as const;
/** What a row is drawn with when no icon was chosen for it: by its place among the rows that are sent. */
export function serveMark(items: readonly { title: string }[], at: number) {
  const [icon, color] = serveMarks[items.slice(0, at).filter((item) => item.title.trim()).length % serveMarks.length]!;
  return { icon, color };
}
const task = z.object({ title: text(80), detail: text(80), icon: z.enum(rowIcons).optional() }).strict();
/** Where hands are needed. The button leads to a form of the ministry's or an address it typed; without one there is no button. */
export const serve = definePart(z.object({ ...base, type: z.literal("serve"), heading: text(120), items: z.array(task).max(4), buttonLabel: text(60), url: optionalUrl }).strict())({
  type: "serve",
  create: (id, c) => ({ id, type: "serve", heading: c("serveHeading"), items: [{ title: "", detail: "" }, { title: "", detail: "" }], buttonLabel: c("serveButton"), url: "" }),
  fields: [["heading", "text"], ["buttonLabel", "text"], ["url", "url"]],
  rows: { fields: [["icon", { select: rowIcons }], ["title", "text"], ["detail", "text"]], max: 4, empty: { title: "", detail: "" } },
  summary: (block) => block.heading,
  links: (block) => linked(block.buttonLabel, block.url),
  render(block, kit) {
    const items = block.items.map((item, at) => ({ item, at })).filter(({ item }) => item.title.trim());
    if (!items.length) return empty;
    const mark = (at: number) => {
      const usual = serveMark(block.items, at), colour = rowColours[usual.color], glyph = kit.asset(rowIconFiles[block.items[at]!.icon ?? usual.icon]);
      return tile(kit, glyph ? `<img src="${kit.esc(glyph)}" alt="" width="24" height="24" style="display:inline-block;width:24px;height:24px;border:0">` : "", 48, 52, 14, colour);
    };
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:12px")}">${kit.esc(block.heading)}</h3>` : "";
    const rule = `<tr><td></td><td style="font-size:0;line-height:0">${kit.table(`<tr><td class="em-rule" style="border-top:1px solid ${K.line};font-size:0;line-height:0;height:1px">&nbsp;</td></tr>`)}</td></tr>`;
    const rows = items.map(({ item, at }, index) => `${index ? rule : ""}<tr><td width="62" valign="middle" style="width:62px;padding:12px 0">${mark(at)}</td><td valign="middle" style="padding:12px 0"><p class="em-ink"${kit.edit(`items.${at}.title`)} style="${kit.line(16.5, 22, 600)}">${kit.esc(item.title)}</p>${kit.p(item.detail, kit.line(14.5, 20, 400, kit.muted), "em-muted", `items.${at}.detail`)}</td></tr>`).join("");
    const button = block.url || kit.editing ? kit.button(block.buttonLabel, block.url, "buttonLabel") : empty;
    return { html: kit.card(`<div class="em-in" style="padding:24px 20px 20px">${heading}${kit.table(rows)}${button.html ? `<div style="padding-top:12px">${button.html}</div>` : ""}</div>`),
      text: lines(kit, [block.heading, ...items.map(({ item }) => [item.title, item.detail].filter((word) => word.trim()).join(": "))], block.buttonLabel, block.url) };
  },
});

/** A question of one of the ministry's forms. Every answer opens the form, where the person chooses; nothing is answered from the email itself. */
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
    const href = kit.link(block.url) ?? (kit.editing ? "https://example.invalid/" : null);
    // Without an address the answers are a plain list: nothing is drawn as a button that leads nowhere.
    const gap = '<tr><td height="9" style="height:9px;font-size:0;line-height:0">&nbsp;</td></tr>';
    const rows = answers.map((item) => href
      ? `<tr><td class="em-soft" align="center" bgcolor="${kit.soft}" style="background:${kit.soft};border-radius:25px"><a href="${kit.esc(href)}" target="_blank" class="em-onsoft" style="display:block;padding:14px 16px;font-family:${kit.font};font-size:16px;line-height:22px;font-weight:600;color:${kit.colorText};text-decoration:none">${kit.esc(item)}</a></td></tr>`
      : `<tr><td><p class="em-ink" style="${kit.line(16.5, 24, 400)}">${kit.esc(item)}</p></td></tr>`).join(gap);
    // With answers to press, a button of its own would only say the same again.
    const button = answers.length ? empty : kit.button(block.buttonLabel, block.url, "buttonLabel");
    return { html: kit.card(`<div class="em-in" style="padding:22px 22px 22px"><h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:16px")}">${kit.esc(block.heading)}</h3>${answers.length ? kit.table(rows) : ""}${button.html ? `<div style="padding-top:6px">${button.html}</div>` : ""}</div>`),
      text: lines(kit, [block.heading, ...answers.map((item) => `- ${item}`)], block.buttonLabel, block.url) };
  },
});
