/** The kinds of block earlier drafts may hold. They are drawn in the new look with every word kept; the editor no longer offers most of them. */
import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { sharedMessage } from "../../../i18n/errors";
import { alt, base, optionalUrl, picture, text } from "../schema";
import { definePart, empty } from "./define";

export const spacing = { small: 12, medium: 28, large: 52 } as const;

export const image = definePart(z.object({ ...base, type: z.literal("image"), imageUrl: optionalUrl, ...picture, alt, linkUrl: optionalUrl }).strict())({
  type: "image",
  create: (id) => ({ id, type: "image", imageUrl: "", alt: "", linkUrl: "" }),
  fields: [["imageUrl", "picture"], ["linkUrl", "url"]],
  summary: (block) => block.alt,
  pictures: (block) => [block],
  render(block, kit) {
    const url = kit.source(block.fileId, block.imageUrl), link = kit.link(block.linkUrl);
    if (!url) return empty;
    const tag = kit.image(kit.esc(url), kit.alt(block), 600, "", "border-radius:22px");
    return { html: kit.fullRow(`<div style="margin:0 0 14px">${link ? `<a href="${kit.esc(link)}" target="_blank">${tag}</a>` : tag}</div>`),
      text: [block.alt.trim() && !block.decorative ? `[${kit.merge(block.alt)}]` : "", link ?? ""].filter(Boolean).join(" ") };
  },
});

export const video = definePart(z.object({ ...base, type: z.literal("video"), thumbnailUrl: optionalUrl, ...picture, alt, videoUrl: optionalUrl, caption: text(200) }).strict())({
  type: "video",
  create: (id, c) => ({ id, type: "video", thumbnailUrl: "", alt: "", videoUrl: "", caption: c("caption") }),
  fields: [["videoUrl", "url"], ["thumbnailUrl", "picture"], ["caption", "text"]],
  summary: (block) => block.caption,
  pictures: (block) => [{ imageUrl: block.thumbnailUrl, fileId: block.fileId, alt: block.alt, decorative: block.decorative }],
  render(block, kit) {
    // Email cannot play video: a thumbnail with a play button that links to the video, drawn with table cells over the thumbnail.
    const thumb = kit.source(block.fileId, block.thumbnailUrl), link = kit.link(block.videoUrl), label = kit.merge(block.alt).trim() || sharedMessage("NewsletterEmail.watchVideo");
    const play = `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;border-radius:32px;background:${K.playBackdrop};color:${K.white};font-family:Arial,sans-serif;font-size:28px;line-height:64px;text-align:center">&#x25B6;</td></tr></table>`;
    const inner = link ? `<a href="${kit.esc(link)}" target="_blank" aria-label="${kit.esc(label)}" style="display:block;text-decoration:none">${play}</a>` : play;
    const picture = thumb ? kit.overPicture(thumb, 320, 0, label, `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="em-pic-tall" height="320" align="center" valign="middle" style="height:320px">${inner}</td></tr></table>`, "em-pic-tall") : "";
    const watch = link ? `<p style="margin:8px 0 0;font-family:${kit.font};font-size:15px"><a href="${kit.esc(link)}" class="em-brand" style="color:${kit.linkText};font-weight:600">${kit.esc(sharedMessage("NewsletterEmail.watchVideo"))}</a></p>` : "";
    const title = block.caption.trim() ? `<h3 class="em-ink"${kit.edit("caption")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em")}">${kit.esc(block.caption)}</h3>` : "";
    if (!picture && !title && !watch) return empty;
    return { html: kit.card(`${picture}${title || watch ? `<div class="em-in" style="padding:22px 34px 26px">${title}${watch}</div>` : ""}`),
      text: [kit.merge(block.caption), link ? `${sharedMessage("NewsletterEmail.watchVideo")}: ${link}` : ""].filter(Boolean).join("\n") };
  },
});

export const imageText = definePart(z.object({ ...base, type: z.literal("imageText"), imageUrl: optionalUrl, ...picture, alt, heading: text(160), text: text(800), side: z.enum(["left", "right"]) }).strict())({
  type: "imageText",
  create: (id, c) => ({ id, type: "imageText", imageUrl: "", alt: "", heading: c("heading"), text: c("text"), side: "left" }),
  fields: [["heading", "text"], ["text", "area"], ["imageUrl", "picture"], ["side", { select: ["left", "right"] }]],
  summary: (block) => block.heading,
  pictures: (block) => [block],
  render(block, kit) {
    const own = Boolean(block.fileId || block.imageUrl);
    const picture = own ? kit.source(block.fileId, block.imageUrl) : null;
    if (block.side === "right" && picture) {
      const words = `${kit.p(block.heading, kit.line(16.5, 21, 600))}${kit.p(block.text, kit.line(14.5, 20, 400, kit.muted, "margin-top:2px"), "em-muted")}`;
      return { html: kit.card(kit.table(`<tr><td valign="middle" style="padding:13px 14px 13px 16px">${words}</td><td width="92" valign="middle" style="width:92px;padding:13px 16px 13px 0"><img src="${kit.esc(picture)}" alt="${kit.alt(block)}" width="92" height="76" style="display:block;width:92px;height:76px;object-fit:cover;border-radius:14px;border:0"></td></tr>`)),
        text: [kit.merge(block.heading), kit.merge(block.text)].filter(Boolean).join("\n") };
    }
    return block.heading.trim() || block.text.trim() || own ? kit.rows([{ front: own ? "picture" : "none", imageUrl: block.imageUrl, fileId: block.fileId, alt: block.alt, decorative: block.decorative, title: block.heading, detail: block.text }], false, { title: "heading", detail: "text" }) : empty;
  },
});

export const columns = definePart(z.object({ ...base, type: z.literal("columns"), leftHeading: text(100), leftText: text(500), rightHeading: text(100), rightText: text(500) }).strict())({
  type: "columns",
  create: (id, c) => ({ id, type: "columns", leftHeading: c("leftHeading"), leftText: c("leftText"), rightHeading: c("rightHeading"), rightText: c("rightText") }),
  fields: [["leftHeading", "text"], ["leftText", "area"], ["rightHeading", "text"], ["rightText", "area"]],
  summary: (block) => block.leftHeading,
  render(block, kit) {
    const column = (heading: string, copy: string) => `${heading.trim() ? `<h2 class="em-ink" style="${kit.line(21, 27, 650, kit.bgInk, "margin:30px 4px 12px")}">${kit.esc(heading)}</h2>` : ""}${kit.p(copy, kit.line(17, 26, 400, kit.bgInk, "margin:0 4px 8px"))}`;
    return { html: kit.fullRow(column(block.leftHeading, block.leftText) + column(block.rightHeading, block.rightText)),
      text: [block.leftHeading, block.leftText, block.rightHeading, block.rightText].map(kit.merge).filter(Boolean).join("\n\n") };
  },
});

export const event = definePart(z.object({ ...base, type: z.literal("event"), title: text(160), date: text(60), time: text(60), location: text(160), buttonLabel: text(60), buttonUrl: optionalUrl }).strict())({
  type: "event",
  create: (id, c) => ({ id, type: "event", title: c("title"), date: c("date"), time: c("time"), location: c("location"), buttonLabel: c("button"), buttonUrl: "" }),
  fields: [["title", "text"], ["date", "text"], ["time", "text"], ["location", "text"], ["buttonLabel", "text"], ["buttonUrl", "url"]],
  summary: (block) => block.title,
  links: (block) => [{ label: block.buttonLabel, url: block.buttonUrl }],
  render(block, kit) {
    const detail = [block.time, block.location].filter((value) => value.trim()).join(", "), btn = kit.button(block.buttonLabel, block.buttonUrl, "buttonLabel", "center", true);
    const list = block.title.trim() || block.date.trim() || detail ? kit.rows([{ front: "date", day: block.date, title: block.title, detail }], false, { title: "title" }) : empty;
    if (!list.html && !btn.html) return empty;
    return { html: list.html + (btn.html ? kit.fullRow(`<div style="padding:0 0 14px">${btn.html}</div>`) : ""), text: [list.text, btn.text].filter(Boolean).join("\n") };
  },
});

export const divider = definePart(z.object({ ...base, type: z.literal("divider") }).strict())({
  type: "divider",
  create: (id) => ({ id, type: "divider" }),
  fields: [],
  summary: () => "",
  render: (_, kit) => ({ html: kit.fullRow(`<div class="em-pad" style="padding:0 22px"><hr class="em-rule" style="border:0;border-top:1px solid ${K.line};margin:18px 0"></div>`), text: "---" }),
});

export const spacer = definePart(z.object({ ...base, type: z.literal("spacer"), size: z.enum(["small", "medium", "large"]) }).strict())({
  type: "spacer",
  create: (id) => ({ id, type: "spacer", size: "medium" }),
  fields: [["size", { select: ["small", "medium", "large"] }]],
  summary: () => "",
  render: (block, kit) => ({ html: kit.fullRow(`<div aria-hidden="true" style="height:${spacing[block.size]}px;line-height:${spacing[block.size]}px;font-size:1px">&nbsp;</div>`), text: "" }),
});

export const footer = definePart(z.object({ ...base, type: z.literal("footer"), note: text(300) }).strict())({
  type: "footer",
  create: (id, c) => ({ id, type: "footer", note: c("note") }),
  fields: [["note", "area"]],
  summary: (block) => block.note,
  render: (block, kit) => ({ html: block.note.trim() ? kit.fullRow(`<div class="em-letter" style="padding:24px 14px 0">${kit.p(block.note, kit.line(17, 26, 400, kit.bgInk), "em-ink", "note")}</div>`) : "", text: kit.merge(block.note) }),
});
