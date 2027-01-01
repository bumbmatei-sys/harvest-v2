/** The blocks written by hand from the drawings "more-blocks" (docs/design/reference/newsletter/editor): Side by side, Before and after, In numbers,
 *  Steps, Notice and Team. Nothing in them is read from the app. A part nobody filled in is not sent. */
import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { alt, art, avatarColors, base, optionalUrl, picture, rowIcons, text } from "../schema";
import { rowIconFiles } from "../rows";
import { definePart, empty } from "./define";

export const sideBySide = definePart(z.object({ ...base, type: z.literal("sideBySide"), title: text(120), text: text(300), buttonLabel: text(60), buttonUrl: optionalUrl, imageUrl: optionalUrl, ...picture, alt, art }).strict())({
  type: "sideBySide",
  create: (id) => ({ id, type: "sideBySide", title: "", text: "", buttonLabel: "", buttonUrl: "", imageUrl: "", alt: "", art: "wheat" }),
  fields: [["imageUrl", "picture"], ["art", { select: ["wheat"] }], ["title", "text"], ["text", "area"], ["buttonLabel", "text"], ["buttonUrl", "url"]],
  summary: (block) => block.title,
  pictures: (block) => [block],
  links: (block) => [{ label: block.buttonLabel, url: block.buttonUrl }],
  render(block, kit) {
    if (!block.title.trim() && !block.text.trim()) return empty;
    const url = kit.pictureOf(block), link = kit.link(block.buttonUrl), label = kit.merge(block.buttonLabel).trim();
    const read = link && label ? `<p style="margin:12px 0 0;font-family:${kit.font};font-size:15.5px;line-height:22px;font-weight:600"><a href="${kit.esc(link)}" target="_blank" class="em-brand" style="color:${kit.colorText};text-decoration:none">${kit.esc(label)}</a></p>` : "";
    const words = `${block.title.trim() ? `<h3 class="em-ink"${kit.edit("title")} style="${kit.line(21, 25, 700, kit.ink, "letter-spacing:-0.025em")}">${kit.esc(block.title)}</h3>` : ""}${kit.p(block.text, kit.line(15.5, 22, 400, kit.muted, "margin-top:6px"), "em-muted", "text")}${read}`;
    const image = url ? `<td width="50%" valign="middle" style="width:50%"><img src="${kit.esc(url)}" alt="${kit.alt(block)}" width="300" height="196" style="display:block;width:100%;height:196px;object-fit:cover;border:0;border-radius:0 22px 22px 0;aspect-ratio:auto"></td>` : "";
    return { html: kit.card(kit.table(`<tr><td width="${url ? "50%" : "100%"}" valign="middle" style="padding:22px 20px">${words}</td>${image}</tr>`)),
      text: [kit.merge(block.title), kit.merge(block.text), link && label ? `${label}: ${link}` : ""].filter(Boolean).join("\n") };
  },
});

const side = z.object({ imageUrl: optionalUrl, ...picture, alt, art, label: text(20) }).strict();
export const beforeAfter = definePart(z.object({ ...base, type: z.literal("beforeAfter"), items: z.array(side).max(2) }).strict())({
  type: "beforeAfter",
  create: (id, c) => ({ id, type: "beforeAfter", items: [{ imageUrl: "", alt: "", art: "dunes", label: c("before") }, { imageUrl: "", alt: "", art: "seedling", label: c("after") }] }),
  fields: [],
  rows: { fields: [["art", { select: ["dunes", "seedling"] }], ["imageUrl", "picture"], ["label", "text"]], max: 2, empty: { imageUrl: "", alt: "", label: "" } },
  summary: (block) => block.items.map((item) => item.label).join(", "),
  pictures: (block) => block.items,
  render(block, kit) {
    const found = block.items.map((item, at) => ({ item, at, url: kit.pictureOf(item) })).filter((entry) => entry.url);
    if (!found.length) return empty;
    const one = (entry: (typeof found)[number]) => {
      const label = kit.merge(entry.item.label).trim();
      const pill = label ? `<span style="display:inline-block;padding:4px 13px;border-radius:99px;background:${K.playBackdrop};color:${K.white};font-family:${kit.font};font-size:13.5px;line-height:20px;font-weight:600">${kit.esc(label)}</span>` : "&nbsp;";
      return kit.overPicture(entry.url, 210, 16, kit.merge(entry.item.alt) || label, `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="210" valign="bottom" style="height:210px;padding:0 0 12px 12px">${pill}</td></tr></table>`, "em-pair");
    };
    return { html: kit.fullRow(`<div style="margin:0 0 14px">${kit.table(`<tr>${found.map((entry, index) => `<td width="${Math.round(100 / found.length)}%" valign="top" style="padding:0 ${index < found.length - 1 ? 3 : 0}px 0 ${index ? 3 : 0}px">${one(entry)}</td>`).join("")}</tr>`)}</div>`),
      text: found.map((entry) => [kit.merge(entry.item.label), entry.item.alt.trim() && !entry.item.decorative ? `[${kit.merge(entry.item.alt)}]` : ""].filter(Boolean).join(" ")).filter(Boolean).join("\n") };
  },
});

const figure = z.object({ number: text(12), meaning: text(40) }).strict();
export const numbers = definePart(z.object({ ...base, type: z.literal("numbers"), heading: text(120), items: z.array(figure).max(3) }).strict())({
  type: "numbers",
  create: (id) => ({ id, type: "numbers", heading: "", items: [{ number: "", meaning: "" }, { number: "", meaning: "" }, { number: "", meaning: "" }] }),
  fields: [["heading", "text"]],
  rows: { fields: [["number", "text"], ["meaning", "text"]], max: 3, empty: { number: "", meaning: "" } },
  summary: (block) => block.heading,
  render(block, kit) {
    const items = block.items.map((item, at) => ({ item, at })).filter(({ item }) => item.number.trim());
    if (!items.length && !block.heading.trim()) return empty;
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(18, 24, 600, kit.ink, "letter-spacing:-0.015em;margin-bottom:16px")}">${kit.esc(block.heading)}</h3>` : "";
    // Long figures stand under each other, so that none is broken in the middle.
    const stacked = items.reduce((length, { item }) => length + item.number.trim().length, 0) > 12;
    const cells = items.map(({ item, at }) => `<td valign="top" style="padding:0 ${stacked ? 0 : 10}px ${stacked ? 12 : 0}px 0"><p class="em-brand"${kit.edit(`items.${at}.number`)} style="${kit.line(40, 44, 700, kit.colorText, "letter-spacing:-0.03em;white-space:nowrap;font-variant-numeric:tabular-nums;margin-bottom:4px")}">${kit.esc(item.number)}</p>${kit.p(item.meaning, kit.line(13.5, 18, 400, kit.muted), "em-muted", `items.${at}.meaning`)}</td>`);
    return { html: kit.card(`<div class="em-in" style="padding:24px 20px">${heading}${items.length ? kit.table(stacked ? cells.map((cell) => `<tr>${cell}</tr>`).join("") : `<tr>${cells.join("")}</tr>`) : ""}</div>`),
      text: [kit.merge(block.heading), ...items.map(({ item }) => `${kit.merge(item.number)} ${kit.merge(item.meaning)}`.trim())].filter(Boolean).join("\n") };
  },
});

const step = z.object({ title: text(80), detail: text(120), state: z.enum(["done", "now", "next"]) }).strict();
export const steps = definePart(z.object({ ...base, type: z.literal("steps"), heading: text(120), items: z.array(step).max(6) }).strict())({
  type: "steps",
  create: (id) => ({ id, type: "steps", heading: "", items: [{ title: "", detail: "", state: "done" }, { title: "", detail: "", state: "now" }, { title: "", detail: "", state: "next" }] }),
  fields: [["heading", "text"]],
  rows: { fields: [["state", { select: ["done", "now", "next"] }], ["title", "text"], ["detail", "text"]], max: 6, empty: { title: "", detail: "", state: "next" } },
  summary: (block) => block.heading,
  render(block, kit) {
    const items = block.items.map((item, at) => ({ item, at })).filter(({ item }) => item.title.trim());
    if (!items.length && !block.heading.trim()) return empty;
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:14px")}">${kit.esc(block.heading)}</h3>` : "";
    // A filled circle is done (with a tick), a ring is where things stand, an empty one is still to come; the line between is coloured up to "now".
    const dot = (state: "done" | "now" | "next") => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="${state === "done" ? "em-fill" : "em-card"}" align="center" valign="middle" width="${state === "now" ? 14 : 22}" height="${state === "now" ? 14 : 22}" style="width:${state === "now" ? 14 : 22}px;height:${state === "now" ? 14 : 22}px;border-radius:13px;background:${state === "done" ? kit.fill : K.white};border:${state === "now" ? `6px solid ${kit.fill}` : state === "next" ? `2px solid ${K.line}` : `2px solid ${kit.fill}`};color:${K.white};font-family:Arial,sans-serif;font-size:13px;line-height:14px">${state === "done" ? "&#x2713;" : ""}</td></tr></table>`;
    const rows = items.map(({ item, at }, index) => `<tr><td width="42" valign="top" align="center" style="width:42px">${dot(item.state)}${index < items.length - 1 ? `<div style="width:2px;height:28px;margin:0 auto;background:${item.state === "done" ? kit.fill : K.line};font-size:0;line-height:0">&nbsp;</div>` : ""}</td><td valign="top" style="padding:0 0 ${index < items.length - 1 ? 14 : 0}px"><p class="em-ink"${kit.edit(`items.${at}.title`)} style="${kit.line(16.5, 22, 600)}">${kit.esc(item.title)}</p>${kit.p(item.detail, kit.line(14.5, 20, 400, kit.muted), "em-muted", `items.${at}.detail`)}</td></tr>`).join("");
    return { html: kit.card(`<div class="em-in" style="padding:24px 22px">${heading}${kit.table(rows)}</div>`),
      text: [kit.merge(block.heading), ...items.map(({ item }) => `${item.state === "done" ? "[x]" : item.state === "now" ? "[>]" : "[ ]"} ${kit.merge(item.title)}${item.detail.trim() ? `: ${kit.merge(item.detail)}` : ""}`)].filter(Boolean).join("\n") };
  },
});

export const notice = definePart(z.object({ ...base, type: z.literal("notice"), icon: z.enum(rowIcons), title: text(120), text: text(300) }).strict())({
  type: "notice",
  create: (id) => ({ id, type: "notice", icon: "clock", title: "", text: "" }),
  fields: [["icon", { select: rowIcons }], ["title", "text"], ["text", "area"]],
  summary: (block) => block.title,
  render(block, kit) {
    if (!block.title.trim() && !block.text.trim()) return empty;
    // The hosted glyphs are white, so the icon stands on a small tile of the ministry's colour.
    const glyph = kit.asset(rowIconFiles[block.icon]);
    const mark = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="em-mark" align="center" valign="middle" width="34" height="34" bgcolor="${kit.fill}" style="width:34px;height:34px;border-radius:17px;background:${kit.fill}">${glyph ? `<img src="${kit.esc(glyph)}" alt="" width="18" height="18" style="display:inline-block;width:18px;height:18px;border:0">` : ""}</td></tr></table>`;
    // The clock is drawn with borders, so that it takes the ministry's colour; the other glyphs are hosted white pictures and need their tile.
    const clock = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="em-line" width="18" height="18" valign="top" style="width:18px;height:18px;border:2px solid ${kit.colorText};border-radius:11px;font-size:0;line-height:0"><div class="em-line" style="width:4px;height:5px;margin:3px 0 0 8px;border-left:2px solid ${kit.colorText};border-bottom:2px solid ${kit.colorText};font-size:0;line-height:0">&nbsp;</div></td></tr></table>`;
    const words = `${block.title.trim() ? `<p class="em-ink"${kit.edit("title")} style="${kit.line(17, 23, 700)}">${kit.esc(block.title)}</p>` : ""}${kit.p(block.text, kit.line(15.5, 22, 400, kit.muted, "margin-top:2px"), "em-muted", "text")}`;
    return { html: kit.fullRow(`<div style="margin:0 0 14px">${kit.table(`<tr><td class="em-soft" bgcolor="${kit.soft}" style="background:${kit.soft};border-radius:22px;padding:20px 20px">${kit.table(`<tr><td width="${block.icon === "clock" ? 36 : 46}" valign="top" style="width:${block.icon === "clock" ? 36 : 46}px">${block.icon === "clock" ? clock : mark}</td><td valign="top">${words}</td></tr>`)}</td></tr>`)}</div>`),
      text: [kit.merge(block.title), kit.merge(block.text)].filter(Boolean).join("\n") };
  },
});

const member = z.object({ name: text(60), role: text(60), imageUrl: optionalUrl.optional(), ...picture, alt: alt.optional() }).strict();
export const team = definePart(z.object({ ...base, type: z.literal("team"), heading: text(120), items: z.array(member).max(6) }).strict())({
  type: "team",
  create: (id) => ({ id, type: "team", heading: "", items: [{ name: "", role: "" }, { name: "", role: "" }, { name: "", role: "" }] }),
  fields: [["heading", "text"]],
  rows: { fields: [["imageUrl", "picture"], ["name", "text"], ["role", "text"]], max: 6, empty: { name: "", role: "", imageUrl: "", alt: "" } },
  summary: (block) => block.heading,
  // Without words of its own a member's picture is described by their name, as the email writes it.
  pictures: (block) => block.items.map((item) => ({ imageUrl: item.imageUrl, fileId: item.fileId, alt: item.alt?.trim() || item.name, decorative: item.decorative })),
  render(block, kit) {
    const items = block.items.map((item, at) => ({ item, at })).filter(({ item }) => item.name.trim() || item.fileId || item.imageUrl);
    if (!items.length && !block.heading.trim()) return empty;
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em;margin-bottom:16px")}">${kit.esc(block.heading)}</h3>` : "";
    const person = ({ item, at }: (typeof items)[number], index: number) => {
      const color = avatarColors[index % avatarColors.length]!, letters = kit.initials(kit.merge(item.name));
      const url = kit.pictureOf(item);
      const avatar = url
        ? `<img src="${kit.esc(url)}" alt="${item.decorative ? "" : kit.alt({ alt: item.alt ?? "", decorative: false }) || kit.esc(kit.merge(item.name))}" width="68" height="68" style="display:block;width:68px;height:68px;border-radius:34px;object-fit:cover;border:0">`
        : kit.circle(68, K.avatar[color].soft, K.avatar[color].ink, letters, `em-pa-${color}`);
      return `<td width="33%" valign="top" align="center" style="padding:0 4px 12px"><table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td>${avatar}</td></tr></table><p class="em-ink"${kit.edit(`items.${at}.name`)} style="${kit.line(16.5, 22, 600, kit.ink, "padding-top:10px")}">${kit.esc(item.name)}</p>${kit.p(item.role, kit.line(14, 19, 400, kit.muted), "em-muted", `items.${at}.role`)}</td>`;
    };
    const rows = Array.from({ length: Math.ceil(items.length / 3) }, (_, row) => `<tr>${items.slice(row * 3, row * 3 + 3).map((entry, index) => person(entry, row * 3 + index)).join("")}</tr>`).join("");
    return { html: kit.card(`<div class="em-in" style="padding:24px 18px 12px">${heading}${items.length ? kit.table(rows) : ""}</div>`),
      text: [kit.merge(block.heading), ...items.map(({ item }) => [kit.merge(item.name), kit.merge(item.role)].filter((word) => word.trim()).join(", "))].filter(Boolean).join("\n") };
  },
});
