import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { align, art, artIds, base, optionalUrl, picture, alt, text } from "../schema";
import { definePart, empty } from "./define";

/**
 * The opening of the email. `card`: a picture on top of a white card (with a play mark and length for a video). `open`: the picture edge to edge and the
 * title on the canvas. `story`: a card with a smaller title, for one story among others. Every part may be left out.
 */
export const hero = definePart(z.object({ ...base, type: z.literal("hero"), imageUrl: optionalUrl, ...picture, alt, heading: text(160), text: text(600), buttonLabel: text(60), buttonUrl: optionalUrl,
    kicker: text(60).optional(), align: align.optional(), style: z.enum(["card", "open", "story", "over", "plain"]).optional(), noButton: z.boolean().optional(), art, play: z.boolean().optional(), length: text(12).optional() }).strict())({
  type: "hero",
  create: (id, c) => ({ id, type: "hero", imageUrl: "", alt: "", heading: c("heading"), text: c("text"), buttonLabel: c("button"), buttonUrl: "" }),
  fields: [["style", { select: ["card", "open", "story", "over", "plain"] }], ["art", { select: artIds }], ["imageUrl", "picture"], ["play", "switch"], ["length", "text"], ["kicker", "text"], ["heading", "text"], ["text", "area"], ["buttonLabel", "text"], ["buttonUrl", "url"], ["align", { select: ["left", "center"] }]],
  summary: (block) => block.heading,
  pictures: (block) => [block],
  links: (block) => block.noButton ? [] : [{ label: block.buttonLabel, url: block.buttonUrl }],
  render(block, kit) {
    const open = block.style === "open", story = block.style === "story", centre = block.align === "center", centred = centre ? "text-align:center" : "";
    const btn = block.noButton ? empty : kit.button(block.buttonLabel, block.buttonUrl, "buttonLabel"), url = block.style === "plain" ? null : kit.pictureOf(block);
    if (block.style === "over" && url) {
      // The words lie on the picture's foot, on a dark panel so they read whatever the picture shows (old Outlook draws the panel solid).
      const lines = kit.p(block.kicker ?? "", kit.line(15, 20, 600, K.white, `margin-bottom:6px;${centred}`), "", "kicker")
        + (block.heading.trim() ? `<h1${kit.edit("heading")} style="${kit.line(34, 38, 700, K.white, `letter-spacing:-0.03em;text-wrap:balance;${centred}`)}">${kit.esc(block.heading)}</h1>` : "")
        + kit.p(block.text, kit.line(16, 23, 400, K.white, `padding-top:8px;${centred}`), "", "text") + (btn.html ? `<div style="padding-top:16px">${btn.html}</div>` : "");
      const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="430" valign="bottom" style="height:430px;padding:14px">${lines ? `<div style="padding:18px 18px 20px;border-radius:18px;background-color:${K.verse};background:${K.playBackdrop}">${lines}</div>` : ""}</td></tr></table>`;
      return { html: kit.card(kit.overPicture(url, 430, 22, kit.merge(block.alt) || kit.merge(block.heading), inner, "em-over")),
        text: [kit.merge(block.kicker ?? ""), kit.merge(block.heading), kit.merge(block.text), btn.text].filter(Boolean).join("\n") };
    }
    // A part nobody filled in is not sent as an empty card.
    if (!url && !btn.html && !block.heading.trim() && !block.text.trim() && !block.kicker?.trim()) return empty;
    const height = open ? 400 : centre || block.play ? 360 : 320, sizeClass = open ? "em-big" : centre || block.play ? "em-pic-tall" : "em-pic";
    const address = url ? kit.esc(url) : "";
    let picture = url ? kit.image(address, kit.alt(block), 600, `class="${sizeClass}" height="${height}"`, `height:${height}px;object-fit:cover`) : "";
    if (url && block.play) {
      // The play mark and the length lie over the picture (drawn with table cells; old Outlook shows the picture as a cell background).
      const link = kit.link(block.buttonUrl);
      const mark = `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" valign="middle" width="72" height="72" bgcolor="${K.white}" style="width:72px;height:72px;border-radius:36px;background:${K.playMark};color:${kit.ink};font-family:Arial,sans-serif;font-size:26px;line-height:72px;text-align:center">&#x25B6;</td></tr></table>`;
      // The space above matches the line of the length below, so the mark sits in the middle of the picture.
      const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="40" style="height:40px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td class="em-play" height="${height - 80}" align="center" valign="middle" style="height:${height - 80}px">${link ? `<a href="${kit.esc(link)}" target="_blank" aria-label="${kit.esc(block.heading)}" style="display:block;text-decoration:none">${mark}</a>` : mark}</td></tr>`
        + `<tr><td height="40" align="right" valign="top" style="height:40px;padding:0 14px 0 0">${block.length?.trim() ? `<span style="display:inline-block;padding:3px 10px;border-radius:99px;background:${K.playBackdrop};font-family:${kit.font};font-size:13px;line-height:18px;font-weight:600;color:${K.white}">${kit.esc(block.length)}</span>` : ""}</td></tr></table>`;
      picture = kit.overPicture(url, height, 0, kit.merge(block.alt) || kit.merge(block.heading), inner, sizeClass);
    }
    const kicker = kit.p(block.kicker ?? "", kit.line(16, 22, 600, open ? kit.bgColorText : kit.colorText, `margin-bottom:8px;${centred}`), "em-kick", "kicker");
    const size = open ? 52 : story ? 21 : 42;
    const heading = block.heading.trim() ? `<${story ? "h3" : "h1"} class="em-ink ${open ? "em-title" : story ? "em-story" : "em-h1"}"${kit.edit("heading")} style="${kit.line(size, Math.round(size * (story ? 1.25 : 1.1)), 700, open ? kit.bgInk : kit.ink, `letter-spacing:-${story ? "0.025" : "0.038"}em;text-wrap:balance;margin-bottom:${open ? 0 : story ? 8 : 12}px;${centred}`)}">${kit.esc(block.heading)}</${story ? "h3" : "h1"}>` : "";
    const lead = kit.p(block.text, open ? kit.line(21, 30, 400, kit.bgInk, "letter-spacing:-0.015em;padding-top:16px") : kit.line(17, 26, 400, kit.muted, centre ? `text-wrap:balance;${centred}` : ""), open ? "em-ink em-lead" : "em-muted", "text");
    const actions = btn.html ? `<div style="padding-top:22px">${btn.html}</div>` : "";
    const words = [kit.merge(block.kicker ?? ""), kit.merge(block.heading), kit.merge(block.text), btn.text].filter(Boolean).join("\n");
    if (open) return { html: kit.fullRow(`${picture ? `<div class="em-bleed">${picture.replace('style="', 'style="border-radius:26px;')}</div>` : ""}<div class="em-letter" style="padding:${picture ? 30 : 14}px 14px ${kit.after === "text" ? 0 : 20}px">${kicker}${heading}${lead}${actions}</div>`), text: words };
    const body = kicker + heading + lead + actions;
    return { html: kit.card(`${picture}${body ? `<div class="em-in em-hero em-card" style="padding:32px 34px 34px;background:${K.white};border-radius:22px">${body}</div>` : ""}`), text: words };
  },
});
