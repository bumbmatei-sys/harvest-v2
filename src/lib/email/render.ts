import { sharedMessage } from "../../i18n/errors";
import type { RichBlock, RichInline } from "../rich-text";
import { emailColors as K } from "./email-theme-registry";
import { defaultBrand, fontStacks, partOf, radiusPx, type EmailDocument } from "./blocks";
import { buttonFill, buttonOn, contrast, deep, inkOn, onColor, readable, seen, shade, tint } from "./colour";
import { httpsUrl, type AvatarColor, type Row } from "./schema";
import type { EmailKit, Part } from "./kit";
import { rowIconFiles, rowTiles, type RowMarks } from "./rows";

export { buttonFill, buttonOn, contrast, deep, inkOn, onColor, readable, seen, shade, tint };
export { networkOf } from "./parts/social";

export type RenderContext = { preheader?: string | null; firstName?: string; ministryName?: string; unsubscribe: string;
  /** Public address of each uploaded image (file id to URL), supplied by the server only for ready, public images. */
  images?: ReadonlyMap<string, string>;
  /** Editor preview only: lets uploaded images use this app's own (possibly http) origin. Never set on a send path. */
  preview?: boolean;
  /** Where the pictures that come with Harvest are served, when it is not where the unsubscribe page is. */
  assetOrigin?: string;
  /** The day the email goes out, written beside the ministry's name. */
  sentOn?: Date;
  /** The campaign's or ministry's time zone, in which that day is written. */
  timeZone?: string;
  /** Send path only, when the ministry counts link clicks: maps a content link to its redirect address. Never applied to the unsubscribe or image addresses. */
  track?: (url: string) => string;
  /** Adds the footer line saying the ministry counts link clicks. */
  clicksCounted?: boolean;
  /** The editor's canvas: texts carry the field they come from, and only the light look is drawn. */
  editing?: boolean };

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clamp = (hex: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;

/** Email-safe HTML: tables, inline styles, 600px, bulletproof buttons, https-only links and images, and an unsubscribe + address footer that no block can remove. */
/** "December 25", in the given zone; a zone this runtime does not know falls back to its own. */
function writtenDay(moment: Date, timeZone?: string) {
  const format = (zone?: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: zone }).format(moment);
  try { return format(timeZone); } catch { return format(); }
}

export function renderEmail(doc: EmailDocument, context: RenderContext) {
  const unsubscribe = httpsUrl(context.unsubscribe);
  if (!unsubscribe || /[<>]/.test(unsubscribe)) throw new Error("NEWSLETTER_UNSUBSCRIBE_UNAVAILABLE");
  const brand = { ...defaultBrand, ...doc.brand };
  const primary = clamp(brand.primary, K.defaultPrimary), accent = clamp(brand.accent, K.defaultAccent);
  // The beige every ministry started with becomes the soft grey; a canvas someone chose stays.
  const chosen = clamp(brand.canvas, K.defaultCanvas), canvas = chosen.toLowerCase() === K.formerCanvas ? K.defaultCanvas : chosen;
  const font = fontStacks[brand.font] ?? fontStacks.helvetica;
  const ink = K.ink, muted = K.muted;
  const merge = (value: string) => value.replace(/\{\{(firstName|ministryName)\}\}/g, (_, key: "firstName" | "ministryName") =>
    context[key]?.trim() || sharedMessage(key === "firstName" ? "NewsletterEmail.fallbackFirstName" : "NewsletterEmail.fallbackMinistry"));
  const esc = (value: string) => escapeHtml(merge(value));
  const multiline = (value: string) => esc(value).replace(/\r?\n/g, "<br>");
  const radius = radiusPx[brand.buttonRadius] ?? 999;
  // The giving bar is a shape without words, so it keeps the stricter rule.
  const fill = buttonFill(primary), bar = seen(fill, K.white), soft = tint(primary, 0.88), colorText = primary.toLowerCase() === K.templateBlue ? K.templateBlueText : readable(primary, K.white), linkText = readable(primary, tint(primary, 0.9));
  const bgInk = inkOn(canvas, ink, K.white), bgMuted = inkOn(canvas, muted, bgInk), bgColorText = contrast(colorText, canvas) >= 4.5 ? colorText : contrast(primary, canvas) >= 4.5 ? primary : bgInk;
  /** A validated content link as it goes into the message: the redirect address when clicks are counted, otherwise unchanged. */
  const link = (value: string | undefined) => { const url = value ? httpsUrl(value) : null; return url ? context.track ? context.track(url) : url : null; };

  // The drawn parts (docs/design/reference/newsletter/email): white cards with 22px corners and one soft shadow on the soft canvas (square and flat in
  // old Outlook). Inline values are the computer's; the narrow-screen classes below set the phone's.
  const fullRow = (inner: string) => `<tr><td>${inner}</td></tr>`;
  const table = (rows: string, attrs = "", style = "") => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${attrs} style="border-collapse:separate;${style}">${rows}</table>`;
  const card = (inner: string, margin = "0 0 14px") => fullRow(table(`<tr><td class="em-card" bgcolor="${K.white}" style="background:${K.white};border-radius:22px;box-shadow:${K.shadow};overflow:hidden">${inner}</td></tr>`, "", `margin:${margin}`));
  const line = (size: number, height: number, weight = 400, colour: string = ink, extra = "") => `overflow-wrap:anywhere;margin:0;font-family:${font};font-size:${size}px;line-height:${height}px;font-weight:${weight};color:${colour};${extra}`;
  const edit = (field: string) => context.editing ? ` data-edit="${escapeHtml(field)}"` : "";
  const p = (value: string, style: string, classes = "em-ink", field?: string) => value.trim() ? `<p class="${classes}"${field ? edit(field) : ""} style="${style}">${multiline(value)}</p>` : "";
  // The editor marks a merge tag's name with invisible characters; they are no one's initial.
  const initials = (name: string) => name.replace(/[\u2061-\u2064]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
  const circle = (size: number, background: string, colour: string, words: string, classes = "") => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="${classes}" align="center" valign="middle" width="${size}" height="${size}" bgcolor="${background}" style="width:${size}px;height:${size}px;border-radius:${size / 2}px;background:${background};color:${colour};font-family:${font};font-size:${size > 40 ? 15 : 13}px;font-weight:700;text-align:center;white-space:nowrap;padding:0">${escapeHtml(words)}</td></tr></table>`;

  /** Outlook-safe button: a VML round rectangle for Outlook, a padded anchor everywhere else. */
  /** `onCanvas` marks a button standing on the email's background, not on a card. */
  function button(label: string, href: string, field?: string, align: "center" | "left" = "center", onCanvas = false): Part {
    // In the editor a button shows as soon as it has words, with or without its link.
    const url = link(href) ?? (context.editing ? "https://example.invalid/" : null), labelText = merge(label).trim();
    if (!url || !labelText) return { html: "", text: "" };
    const solid = brand.buttonStyle === "solid", textColor = solid ? onColor(fill) : onCanvas && contrast(linkText, canvas) < 4.5 ? bgColorText : linkText, arc = Math.min(50, Math.round(radius / 0.44));
    const html = `<table role="presentation" class="em-btn" cellpadding="0" cellspacing="0" border="0"${align === "center" ? ' align="center"' : ""} width="260" style="width:260px;margin:${align === "center" ? "0 auto" : "0"}"><tr><td align="center"${solid ? ` bgcolor="${fill}"` : ""} class="${solid ? "em-button" : "em-line"}" style="border-radius:${radius}px;border:2px solid ${fill};background:${solid ? fill : "transparent"}">`
      + `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(url)}" style="height:54px;v-text-anchor:middle;width:260px" arcsize="${arc}%" strokecolor="${fill}" ${solid ? `fillcolor="${fill}"` : 'filled="f"'}><w:anchorlock/><center style="color:${textColor};font-family:${font};font-size:16px;font-weight:bold">${escapeHtml(labelText)}</center></v:roundrect><![endif]-->`
      + `<!--[if !mso]><!--><a href="${escapeHtml(url)}" target="_blank" class="${solid ? "em-onfill" : "em-brand"}"${field ? edit(field) : ""} style="display:block;padding:14px 24px;font-family:${font};font-size:17px;line-height:22px;font-weight:600;color:${textColor};text-decoration:none;border-radius:${radius}px">${escapeHtml(labelText)}</a><!--<![endif]-->`
      + `</td></tr></table>`;
    return { html, text: `${labelText}: ${url}` };
  }
  /** An uploaded image is used only through the server-supplied map (so only after the scan passed); otherwise the linked https address. */
  function source(fileId: string | undefined, linked: string | undefined) {
    if (fileId) {
      const mapped = context.images?.get(fileId);
      if (!mapped) return null;
      if (httpsUrl(mapped)) return httpsUrl(mapped);
      if (context.preview && /^\/api\/files\/public\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(mapped)) return mapped;
      if (context.preview) try { const u = new URL(mapped); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u.href : null; } catch { return null; }
      return null;
    }
    return linked ? httpsUrl(linked) : null;
  }
  /** A picture that comes with Harvest, served beside the unsubscribe page (this app's own address in the editor's preview). */
  const asset = (name: string) => context.preview ? `/email/${name}` : httpsUrl(new URL(`/email/${name}`, context.assetOrigin ?? unsubscribe!).href);
  const pictureOf: EmailKit["pictureOf"] = (item) => source(item.fileId, item.imageUrl) ?? (item.fileId || item.imageUrl || !item.art ? null : asset(`${item.art}.jpg`));
  const alt: EmailKit["alt"] = (picture) => picture.decorative ? "" : esc(picture.alt);
  const image: EmailKit["image"] = (url, altHtml, width, attrs = "", style = "") => `<img${attrs ? ` ${attrs}` : ""} src="${url}" alt="${altHtml}" width="${width}" style="display:block;width:100%;max-width:100%;height:auto;aspect-ratio:auto;border:0;font-family:${font};font-size:14px;color:${bgMuted}${style ? `;${style}` : ""}">`;

  /** A person under a letter or a quote: their picture or initials, name and role. */
  function person(name: string, role: string, picture: string | null, onSoft: boolean, color?: AvatarColor, nameField = "name") {
    if (!name.trim() && !role.trim()) return "";
    const letters = initials(merge(name));
    const face = picture ? `<img src="${escapeHtml(picture)}" alt="" width="46" height="46" style="display:block;width:46px;height:46px;object-fit:cover;border-radius:23px;border:0">`
      : !letters ? "" : color ? circle(46, onSoft ? K.white : K.avatar[color].soft, K.avatar[color].ink, letters, onSoft ? "" : `em-pa-${color}`)
        : circle(46, onSoft ? K.white : soft, readable(primary, onSoft ? K.white : soft), letters, onSoft ? "" : "em-soft em-onsoft");
    return table(`<tr>${face ? `<td width="58" valign="middle">${face}</td>` : ""}<td valign="middle">${p(name, line(16.5, 21, 600, onSoft ? ink : bgInk), "em-ink", nameField)}${p(role, line(14.5, 20, 400, onSoft ? muted : bgMuted), "em-muted", "role")}</td></tr>`, "", "margin:4px 0 0");
  }
  const rows = rowTiles({ font, ink, muted, table, card, line, edit, merge, esc, multiline, link, pictureOf, alt, asset });
  /** Words over a picture, readable with pictures off: the cell's own dark colour is behind them. */
  function overPicture(url: string | null, height: number, corners: number, label: string, inner: string, classes: string) {
    const address = url ? escapeHtml(url.replace(/['"()\\;\s<>{}]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))) : "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="${classes}"${address ? ` background="${address}"` : ""} bgcolor="${K.verse}" valign="top" height="${height}" title="${escapeHtml(label)}" style="height:${height}px;border-radius:${corners}px;background-color:${K.verse};${address ? `background-image:url('${address}');background-size:cover;background-position:center` : ""}">`
      + `${address ? `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:600px;height:${height}px"><v:fill type="frame" src="${address}" color="${K.verse}"/><v:textbox inset="0,0,0,0"><![endif]-->` : ""}${inner}${address ? `<!--[if gte mso 9]></v:textbox></v:rect><![endif]-->` : ""}</td></tr></table>`;
  }

  function inline(nodes: RichInline[] | undefined): Part {
    const parts = (nodes ?? []).map((node): Part => {
      if (node.type === "hardBreak") return { html: "<br>", text: "\n" };
      const value = merge(node.text);
      let html = escapeHtml(value), text = value;
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") html = `<strong>${html}</strong>`;
        else if (mark.type === "italic") html = `<em>${html}</em>`;
        else if (mark.type === "link") {
          const url = link(mark.attrs.href);
          if (!url) continue;
          html = `<a href="${escapeHtml(url)}" class="em-brand" style="color:${bgColorText};text-decoration:underline">${html}</a>`;
          if (value !== httpsUrl(mark.attrs.href)) text += ` (${url})`;
        }
      }
      return { html, text };
    });
    return { html: parts.map(p => p.html).join(""), text: parts.map(p => p.text).join("") };
  }
  function rich(block: RichBlock): Part {
    if (block.type === "paragraph") {
      const i = inline(block.content);
      return { html: i.html ? `<p class="em-ink" style="margin:0 0 16px;font-family:${font};font-size:17px;line-height:26px;color:${bgInk};overflow-wrap:anywhere">${i.html}</p>` : "", text: i.text };
    }
    if (block.type === "heading") {
      const i = inline(block.content), size = block.attrs.level === 2 ? 24 : 18;
      return { html: `<h${block.attrs.level} class="em-ink" style="margin:8px 0 12px;font-family:${font};font-size:${size}px;line-height:${Math.round(size * 1.3)}px;color:${bgInk};overflow-wrap:anywhere">${i.html}</h${block.attrs.level}>`, text: i.text.toUpperCase() };
    }
    if (block.type === "blockquote") {
      const nested = block.content.map(rich);
      return { html: `<blockquote class="em-muted" style="margin:0 0 16px;padding:4px 0 4px 16px;border-left:3px solid ${accent};color:${bgMuted}">${nested.map(n => n.html).join("")}</blockquote>`,
        text: nested.map(n => n.text).join("\n").split("\n").map(l => "> " + l).join("\n") };
    }
    const ordered = block.type === "orderedList", start = ordered ? block.attrs?.start ?? 1 : 1;
    const items = block.content.map(item => item.content.map(rich));
    const tag = ordered ? "ol" : "ul";
    return { html: `<${tag}${start > 1 ? ` start="${start}"` : ""} class="em-ink" style="margin:0 0 16px;padding-left:24px;font-family:${font};font-size:16px;line-height:26px;color:${bgInk};overflow-wrap:anywhere">${items.map(item => `<li>${item.map(n => n.html.replace(/^<p[^>]*>|<\/p>$/g, "")).join("")}</li>`).join("")}</${tag}>`,
      text: items.map((item, index) => `${ordered ? start + index + ". " : "- "}${item.map(n => n.text).join("\n")}`).join("\n") };
  }

  const kit: EmailKit = {
    font, ink, muted, bgInk, bgMuted, bgColorText, primary, fill, bar, colorText, soft, linkText, preview: Boolean(context.preview), editing: Boolean(context.editing), sentDay: writtenDay(context.sentOn ?? new Date(), context.timeZone),
    afterCard: () => ["hero", "events", "facts", "articles", "prayer", "giving", "event", "imageText"].includes(kit.before ?? ""),
    merge, edit, esc, multiline, line, p, fullRow, table, card, button, link, source, pictureOf, asset, alt, image,
    logo: brand.logoUrl ? httpsUrl(brand.logoUrl) : null, initials, circle, person, rows: (items: readonly Row[], arrows: boolean, marks?: RowMarks) => rows(items, arrows, rowIconFiles, marks), overPicture, rich,
  };

  const coverUrl = doc.cover ? source(doc.cover.fileId, doc.cover.imageUrl) : null;
  const cover: Part = coverUrl && doc.cover ? { html: card(image(escapeHtml(coverUrl), alt(doc.cover), 600)), text: doc.cover.alt.trim() && !doc.cover.decorative ? `[${merge(doc.cover.alt)}]` : "" } : { html: "", text: "" };
  const rendered = [cover, ...doc.blocks.map((block, index) => {
    kit.before = doc.blocks[index - 1]?.type;
    kit.after = doc.blocks[index + 1]?.type;
    return partOf(block.type).render(block as never, kit);
  })];
  const ministry = merge("{{ministryName}}");
  const address = brand.address.trim() || sharedMessage("NewsletterEmail.addressMissing");
  const unsubscribeLabel = sharedMessage("NewsletterEmail.unsubscribe");
  const counted = context.clicksCounted ? sharedMessage("NewsletterEmail.clicksCounted") : "";
  const countedHtml = counted ? `<p class="em-muted" style="margin:0 0 6px;font-family:${font};font-size:13px;line-height:20px;color:${bgMuted}">${escapeHtml(counted)}</p>` : "";
  const footerHtml = `<tr><td class="em-pad" style="padding:${doc.blocks.some((block) => block.type === "social") ? 16 : 26}px 22px 34px;text-align:center"><p class="em-ink" style="margin:0;font-family:${font};font-size:15px;line-height:24px;font-weight:600;color:${bgInk};overflow-wrap:anywhere">${escapeHtml(ministry)}</p><p class="em-muted" style="margin:0;font-family:${font};font-size:14px;line-height:22px;color:${bgMuted}">${escapeHtml(address).replace(/\r?\n/g, "<br>")}</p>${countedHtml}<p style="margin:8px 0 0;font-family:${font};font-size:14px;line-height:22px"><a href="${escapeHtml(unsubscribe)}" class="em-muted" style="color:${bgMuted};text-decoration:underline">${escapeHtml(unsubscribeLabel)}</a></p></td></tr>`;
  const footerText = `${ministry}\n${address}${counted ? `\n${counted}` : ""}\n${unsubscribeLabel}: ${unsubscribe}`;
  const preheader = context.preheader?.trim() ?? "";
  const hidden = preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${canvas}">${escapeHtml(preheader)}</div>` : "";
  const darkSoft = shade(primary, K.darkCard, 0.7);
  // The drawn blue has a drawn night ink, the light blue; another colour is lightened until it reads.
  const ofBlue = primary.toLowerCase() === K.templateBlue, brandNight = ofBlue ? K.avatar.blue.nightInk : readable(primary, K.darkCard), onSoftNight = ofBlue ? K.avatar.blue.nightInk : readable(primary, darkSoft);
  // In dark, a button and the filled part of a bar must stand out from the dark surfaces and read the right way round.
  const fillNight = seen(fill, K.darkBorder), buttonNight = buttonOn(fill, K.darkCard), markNight = seen(deep(primary), K.darkCanvas);
  const css = `.em-night{display:none}@media only screen and (max-width:620px){.em-wrap{width:100%!important}.em-outer{padding-top:10px!important}.em-pad{padding-left:20px!important;padding-right:20px!important}.em-btn{width:100%!important}`
    + `.em-in{padding:24px 22px 26px!important}.em-h1{font-size:33px!important;line-height:36px!important}.em-title{font-size:40px!important;line-height:44px!important}.em-lead{font-size:21px!important}`
    + `.em-letter{padding-left:6px!important;padding-right:6px!important}.em-verse{font-size:35px!important;line-height:39px!important}.em-verse-pad{padding-left:26px!important;padding-right:26px!important}.em-verse-top{height:250px!important}.em-verse-box{height:340px!important}.em-verse-tall{height:400px!important}.em-verse-box-tall{height:430px!important}`
    + `.em-pic{height:226px!important}.em-pic-tall{height:270px!important}.em-big{height:330px!important}.em-play{height:190px!important}.em-quote-pad{padding:26px 22px 22px!important}.em-quote-text{font-size:23px!important;line-height:30px!important}.em-photo-big{height:210px!important}.em-photo-small{height:140px!important}.em-bleed{margin:0 -16px!important}.em-bleed img{border-radius:0!important}}`
    + `@media (prefers-color-scheme:dark){.em-bg{background:${K.darkCanvas}!important}.em-card{background:${K.darkCard}!important;box-shadow:none!important}.em-ink{color:${K.darkInk}!important}.em-quote{background:${darkSoft}!important}.em-soft{background:${darkSoft}!important}.em-onsoft{color:${onSoftNight}!important}.em-rule{border-color:${K.darkBorder}!important}.em-track{background:${K.darkBorder}!important}.em-brand{color:${brandNight}!important}.em-kick{color:${shade(primary, K.white, 0.6)}!important}.em-line{border-color:${brandNight}!important}.em-muted{color:${K.darkMuted}!important}.em-fill{background:${fillNight}!important}.em-button{background:${buttonNight}!important;border-color:${buttonNight}!important}.em-onfill{color:${onColor(buttonNight)}!important}.em-mark{background:${markNight}!important;color:${onColor(markNight)}!important}.em-day{display:none!important}.em-night{display:block!important}${(["blue", "green", "clay"] as const).map((color) => `.em-pa-${color}{background:${K.avatar[color].night}!important;color:${K.avatar[color].nightInk}!important}`).join("")}}`;
  const html = `<!doctype html><html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]--><style>${css}</style></head>`
    + `<body class="em-bg" style="margin:0;padding:0;background:${canvas}">${hidden}<table role="presentation" class="em-bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${canvas}" style="background:${canvas}"><tr><td class="em-outer" align="center" style="padding:20px 16px 10px">`
    + `<table role="presentation" class="em-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;text-align:left">${rendered.map(p => p.html).join("")}${footerHtml}</table></td></tr></table></body></html>`;
  const text = [preheader, ...rendered.map(p => p.text), footerText].filter(Boolean).join("\n\n").trim();
  return { html, text, css: css.slice(0, css.indexOf("@media (prefers-color-scheme:dark)")), night: css.slice(css.indexOf("@media (prefers-color-scheme:dark){") + "@media (prefers-color-scheme:dark){".length, -1), canvas, font, footer: footerHtml, parts: rendered.map((part) => part.html), headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
}
