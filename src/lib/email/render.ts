import { sharedMessage } from "../../i18n/errors";
import type { RichBlock, RichInline } from "../rich-text";
import { emailColors as K } from "./email-theme-registry";
import { defaultBrand, fontStacks, httpsUrl, radiusPx, type EmailBlock, type EmailDocument } from "./blocks";

export type RenderContext = { preheader?: string | null; firstName?: string; ministryName?: string; unsubscribe: string;
  /** Public address of each uploaded image (file id to URL), supplied by the server only for ready, public images. */
  images?: ReadonlyMap<string, string>;
  /** Editor preview only: lets uploaded images use this app's own (possibly http) origin. Never set on a send path. */
  preview?: boolean;
  /** The day the email goes out, written beside the ministry's name. */
  sentOn?: Date;
  /** Send path only, when the ministry counts link clicks: maps a content link to its redirect address. Never applied to the unsubscribe or image addresses. */
  track?: (url: string) => string;
  /** Adds the footer line saying the ministry counts link clicks. */
  clicksCounted?: boolean };
type Part = { html: string; text: string };

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clamp = (hex: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast ratio of two six-digit colours. */
export function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
/** Readable ink on a colour: near-black or white by relative luminance. */
export function onColor(hex: string) {
  return luminance(hex) > 0.4 ? K.black : K.white;
}
/** A brand colour used as text on `background`: unchanged when it reads there (4.5:1), otherwise the same hue moved toward black or white until it does. */
export function readable(hex: string, background: string) {
  const toward = contrast(K.black, background) > contrast(K.white, background) ? K.black : K.white;
  const mix = (amount: number) => "#" + [1, 3, 5].map(i => { const from = parseInt(hex.slice(i, i + 2), 16), to = parseInt(toward.slice(i, i + 2), 16);
    return Math.round(from + (to - from) * amount).toString(16).padStart(2, "0"); }).join("");
  for (let step = 0; step < 20; step++) { const colour = step ? mix(step / 20) : hex; if (contrast(colour, background) >= 4.5) return colour; }
  return toward;
}
/** Mix a colour toward white (amount 0..1). */
export function tint(hex: string, amount: number) {
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) + (255 - parseInt(hex.slice(i, i + 2), 16)) * amount).toString(16).padStart(2, "0");
  return "#" + mix(1) + mix(3) + mix(5);
}
export const spacing = { small: 12, medium: 28, large: 52 } as const;

/** The fill of a button in the ministry's colour: the colour itself when its words reach 4.5:1, otherwise the same hue deepened until white does. */
export function buttonFill(primary: string) {
  return contrast(onColor(primary), primary) >= 4.5 ? primary : readable(primary, K.white);
}
/** A heading part is a white card. The editor draws from these same values, so it shows what is sent. */
export function heroPanel(primary: string, accent: string) {
  const fill = buttonFill(primary);
  return { background: K.white, ink: K.ink, accent: readable(accent, K.white), button: fill, buttonInk: onColor(fill) };
}

/** Email-safe HTML: tables, inline styles, 600px, bulletproof buttons, https-only links and images, and an unsubscribe + address footer that no block can remove. */
export function renderEmail(doc: EmailDocument, context: RenderContext) {
  const unsubscribe = httpsUrl(context.unsubscribe);
  if (!unsubscribe || /[<>]/.test(unsubscribe)) throw new Error("NEWSLETTER_UNSUBSCRIBE_UNAVAILABLE");
  const brand = { ...defaultBrand, ...doc.brand };
  const primary = clamp(brand.primary, K.defaultPrimary), accent = clamp(brand.accent, K.defaultAccent);
  // The beige every ministry started with becomes the soft grey; a canvas someone chose stays.
  const chosen = clamp(brand.canvas, K.defaultCanvas), canvas = chosen.toLowerCase() === K.formerCanvas ? K.defaultCanvas : chosen;
  const font = fontStacks[brand.font] ?? fontStacks.helvetica;
  const ink = K.ink, muted = K.muted;
  // Brand colours used as text must read on the light canvas and card and, through the dark-scheme classes below, on the dark ones.
  const primaryText = readable(primary, tint(primary, 0.9));
  const merge = (value: string) => value.replace(/\{\{(firstName|ministryName)\}\}/g, (_, key: "firstName" | "ministryName") =>
    context[key]?.trim() || sharedMessage(key === "firstName" ? "NewsletterEmail.fallbackFirstName" : "NewsletterEmail.fallbackMinistry"));
  const esc = (value: string) => escapeHtml(merge(value));
  const multiline = (value: string) => esc(value).replace(/\r?\n/g, "<br>");
  const radius = radiusPx[brand.buttonRadius] ?? 999;
  const fillColour = buttonFill(primary), soft = tint(primary, 0.88);
  /** A validated content link as it goes into the message: the redirect address when clicks are counted, otherwise unchanged. */
  const out = (url: string) => context.track ? context.track(url) : url;

  // Parts sit on the soft canvas; the ones that hold something of their own are white cards with 22px corners and one soft shadow (square and flat in old Outlook).
  const pad = (inner: string) => `<tr><td class="em-pad" style="padding:0 22px">${inner}</td></tr>`;
  const fullRow = (inner: string, style = "") => `<tr><td style="${style}">${inner}</td></tr>`;
  const card = (inner: string, attrs = "") => fullRow(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:0 0 14px"><tr><td class="em-card" bgcolor="${K.white}" ${attrs} style="background:${K.white};border-radius:22px;box-shadow:${K.shadow};overflow:hidden">${inner}</td></tr></table>`);
  const h = (level: 1 | 2 | 3, value: string, extra = "", inkClass = "em-ink") => {
    const size = { 1: 33, 2: 22, 3: 19 }[level];
    return `<h${level} class="${inkClass}" style="margin:0 0 12px;font-family:${font};font-size:${size}px;line-height:${Math.round(size * (level === 1 ? 1.12 : 1.3))}px;letter-spacing:-0.02em;font-weight:700;color:${ink};${extra}">${esc(value)}</h${level}>`;
  };
  const para = (value: string, extra = "", inkClass = "em-ink") => value.trim()
    ? `<p class="${inkClass}" style="margin:0 0 16px;font-family:${font};font-size:17px;line-height:26px;color:${ink};${extra}">${multiline(value)}</p>` : "";

  /** Outlook-safe button: a VML round rectangle for Outlook, a padded anchor everywhere else. */
  function button(label: string, href: string, onPrimary = false, align: "left" | "center" = "left"): Part {
    const valid = httpsUrl(href), labelText = merge(label).trim();
    if (!valid || !labelText) return { html: "", text: "" };
    const url = out(valid);
    const solid = brand.buttonStyle === "solid" || onPrimary;
    const panel = heroPanel(primary, accent);
    const background = onPrimary ? panel.button : fillColour, fg = onPrimary ? panel.buttonInk : onColor(fillColour);
    const border = background;
    const textColor = solid ? fg : primaryText, fill = solid ? background : "transparent";
    const arc = Math.min(50, Math.round(radius / 0.44));
    const html = `<table role="presentation" class="em-btn" cellpadding="0" cellspacing="0" border="0"${align === "center" ? ' align="center"' : ""} width="260" style="width:260px;margin:8px 0 6px"><tr><td align="center"${solid ? ` bgcolor="${background}"` : ""} class="em-button${solid ? "" : " em-line"}" style="border-radius:${radius}px;border:2px solid ${border};background:${fill}">`
      + `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(url)}" style="height:52px;v-text-anchor:middle;width:260px" arcsize="${arc}%" strokecolor="${border}" ${solid ? `fillcolor="${background}"` : 'filled="f"'}><w:anchorlock/><center style="color:${textColor};font-family:${font};font-size:16px;font-weight:bold">${escapeHtml(labelText)}</center></v:roundrect><![endif]-->`
      + `<!--[if !mso]><!--><a href="${escapeHtml(url)}" target="_blank"${solid ? "" : ' class="em-brand"'} style="display:block;padding:15px 24px;font-family:${font};font-size:17px;line-height:22px;font-weight:600;color:${textColor};text-decoration:none;border-radius:${radius}px">${escapeHtml(labelText)}</a><!--<![endif]-->`
      + `</td></tr></table>`;
    return { html, text: `${labelText}: ${url}` };
  }
  /** An uploaded image is used only through the server-supplied map (so only after the scan passed); otherwise the linked https address. */
  function source(fileId: string | undefined, link: string | undefined) {
    if (fileId) {
      const mapped = context.images?.get(fileId);
      if (!mapped) return null;
      if (httpsUrl(mapped)) return httpsUrl(mapped);
      if (context.preview && /^\/api\/files\/public\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(mapped)) return mapped;
      if (context.preview) try { const u = new URL(mapped); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u.href : null; } catch { return null; }
      return null;
    }
    return link ? httpsUrl(link) : null;
  }
  const altOf = (altText: string, decorative?: boolean) => decorative ? "" : esc(altText);
  const imageTag = (url: string, altHtml: string, width: number) => `<img src="${escapeHtml(url)}" alt="${altHtml}" width="${width}" style="display:block;width:100%;max-width:100%;height:auto;border:0">`;

  function inline(nodes: RichInline[] | undefined): Part {
    const parts = (nodes ?? []).map((node): Part => {
      if (node.type === "hardBreak") return { html: "<br>", text: "\n" };
      const value = merge(node.text);
      let html = escapeHtml(value), text = value;
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") html = `<strong>${html}</strong>`;
        else if (mark.type === "italic") html = `<em>${html}</em>`;
        else if (mark.type === "link") {
          const url = httpsUrl(mark.attrs.href);
          if (!url) continue;
          html = `<a href="${escapeHtml(out(url))}" class="em-brand" style="color:${primaryText};text-decoration:underline">${html}</a>`;
          if (value !== url) text += ` (${out(url)})`;
        }
      }
      return { html, text };
    });
    return { html: parts.map(p => p.html).join(""), text: parts.map(p => p.text).join("") };
  }
  function rich(block: RichBlock): Part {
    if (block.type === "paragraph") {
      const i = inline(block.content);
      return { html: i.html ? `<p class="em-ink" style="margin:0 0 16px;font-family:${font};font-size:16px;line-height:26px;color:${ink}">${i.html}</p>` : "", text: i.text };
    }
    if (block.type === "heading") {
      const i = inline(block.content), size = block.attrs.level === 2 ? 24 : 18;
      return { html: `<h${block.attrs.level} class="em-ink" style="margin:8px 0 12px;font-family:${font};font-size:${size}px;line-height:${Math.round(size * 1.3)}px;color:${ink}">${i.html}</h${block.attrs.level}>`, text: i.text.toUpperCase() };
    }
    if (block.type === "blockquote") {
      const nested = block.content.map(rich);
      return { html: `<blockquote class="em-muted" style="margin:0 0 16px;padding:4px 0 4px 16px;border-left:3px solid ${accent};color:${muted}">${nested.map(n => n.html).join("")}</blockquote>`,
        text: nested.map(n => n.text).join("\n").split("\n").map(l => "> " + l).join("\n") };
    }
    const ordered = block.type === "orderedList", start = ordered ? block.attrs?.start ?? 1 : 1;
    const items = block.content.map(item => item.content.map(rich));
    const tag = ordered ? "ol" : "ul";
    return { html: `<${tag}${start > 1 ? ` start="${start}"` : ""} class="em-ink" style="margin:0 0 16px;padding-left:24px;font-family:${font};font-size:16px;line-height:26px;color:${ink}">${items.map(item => `<li>${item.map(n => n.html.replace(/^<p[^>]*>|<\/p>$/g, "")).join("")}</li>`).join("")}</${tag}>`,
      text: items.map((item, index) => `${ordered ? start + index + ". " : "- "}${item.map(n => n.text).join("\n")}`).join("\n") };
  }

  /** A list row: a tile or picture, the name and a muted line, as the app draws its lists. */
  const row = (tile: string, title: string, line: string, extra = "") => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${tile ? `<td width="62" valign="middle" style="padding:14px 0 14px 16px">${tile}</td>` : ""}<td valign="middle" style="padding:14px 16px"><p class="em-ink" style="margin:0;font-family:${font};font-size:17px;line-height:22px;font-weight:600;color:${ink}">${title}</p>${line ? `<p class="em-muted" style="margin:2px 0 0;font-family:${font};font-size:15px;line-height:20px;color:${muted}">${line}</p>` : ""}${extra}</td></tr></table>`;
  /** The red day tile, when the written date names a day of the month; a plain calendar mark otherwise. */
  function dayTile(date: string) {
    const day = /\b([12]?\d|3[01])\b/.exec(date)?.[1], weekday = /\b(sun|mon|tue|wed|thu|fri|sat)/i.exec(date)?.[1];
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="48" height="52" bgcolor="${K.day}" style="width:48px;height:52px;border-radius:14px;background:${K.day};color:${K.white};font-family:${font};font-weight:700;line-height:1.1;text-align:center">${day
      ? `${weekday ? `<span style="display:block;font-size:12px;letter-spacing:0.02em">${escapeHtml(weekday.toUpperCase())}</span>` : ""}<span style="display:block;font-size:21px">${day}</span>` : weekday ? `<span style="font-size:15px">${escapeHtml(weekday.toUpperCase())}</span>` : `<span style="font-size:22px">&#x25A6;</span>`}</td></tr></table>`;
  }

  function renderBlock(block: EmailBlock): Part {
    switch (block.type) {
      case "header": {
        const logo = brand.logoUrl && block.showLogo ? httpsUrl(brand.logoUrl) : null;
        const title = merge(block.title).trim() || context.ministryName?.trim() || "";
        const initials = title.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
        const mark = logo ? `<img src="${escapeHtml(logo)}" alt="" height="36" style="display:block;height:36px;width:auto;border:0;border-radius:10px">`
          : block.showLogo && initials ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="36" height="36" bgcolor="${fillColour}" style="width:36px;height:36px;border-radius:18px;background:${fillColour};color:${onColor(fillColour)};font-family:${font};font-size:13px;font-weight:700">${escapeHtml(initials)}</td></tr></table>` : "";
        const day = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(context.sentOn ?? new Date());
        // Beside its logo or initials the name is in ink, as drawn; without a mark it carries the ministry's colour itself.
        const name = `<span class="${mark ? "em-ink" : "em-brand"}" style="font-family:${font};font-size:16px;font-weight:600;color:${mark ? ink : primaryText}">${escapeHtml(title)}</span>`;
        return { html: fullRow(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${block.align === "center" ? `<td align="center" style="padding:8px 4px 16px">${mark ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">${mark}</td></tr></table>` : ""}<div style="padding-top:8px">${name}</div></td>`
          : `${mark ? `<td width="47" valign="middle" style="padding:8px 0 16px 4px">${mark}</td>` : ""}<td valign="middle" style="padding:8px 0 16px 4px">${name}</td><td valign="middle" align="right" style="padding:8px 4px 16px"><span class="em-muted" style="font-family:${font};font-size:14px;color:${muted};white-space:nowrap">${day}</span></td>`}</tr></table>`), text: title.toUpperCase() };
      }
      case "hero": {
        const url = source(block.fileId, block.imageUrl), btn = button(block.buttonLabel, block.buttonUrl, false, "left");
        const img = url ? imageTag(url, altOf(block.alt, block.decorative), 600) : "";
        // A part nobody filled in is not sent as an empty card.
        if (!img && !btn.html && !block.heading.trim() && !block.text.trim()) return { html: "", text: "" };
        const body = `${block.heading ? h(1, block.heading) : ""}${block.text ? para(block.text, `color:${muted};`, "em-muted") : ""}${btn.html}`;
        return { html: card(`${img}<div class="em-pad em-hero em-card" style="padding:26px 22px 20px;background:${K.white};border-radius:22px">${body}</div>`), text: [merge(block.heading), merge(block.text), btn.text].filter(Boolean).join("\n") };
      }
      case "text": {
        const parts = block.doc.content.map(rich);
        // A part nobody wrote in takes no room in the email.
        if (parts.every(p => !p.text.trim() && !/<(img|hr|li)\b/.test(p.html))) return { html: "", text: "" };
        return { html: fullRow(`<div style="padding:12px 6px 4px">${parts.map(p => p.html).join("")}</div>`), text: parts.map(p => p.text).filter(Boolean).join("\n\n") };
      }
      case "imageText": {
        const url = source(block.fileId, block.imageUrl);
        const img = url ? imageTag(url, altOf(block.alt, block.decorative), 92).replace('style="', 'style="border-radius:14px;') : "";
        const copy = `${block.heading ? h(3, block.heading, "margin-bottom:6px;") : ""}${para(block.text, `margin:0;font-size:15px;line-height:22px;color:${muted};`, "em-muted")}`;
        const media = `<td class="em-thumb" width="92" valign="top" style="width:92px;padding:${block.side === "left" ? "0 14px 0 0" : "0 0 0 14px"}">${img}</td>`;
        const words = `<td valign="top">${copy}</td>`;
        return { html: card(`<div style="padding:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${img ? (block.side === "left" ? media + words : words + media) : words}</tr></table></div>`),
          text: [merge(block.heading), merge(block.text), block.alt && img && !block.decorative ? `[${merge(block.alt)}]` : ""].filter(Boolean).join("\n") };
      }
      case "columns": {
        const col = (heading: string, copy: string, gap: string) => `<td class="em-stack" width="50%" valign="top" style="padding:${gap}">${heading ? h(3, heading, "margin-bottom:6px;") : ""}${para(copy, `margin:0;font-size:15px;line-height:22px;color:${muted};`, "em-muted")}</td>`;
        return { html: card(`<div style="padding:20px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${col(block.leftHeading, block.leftText, "0 12px 0 0")}${col(block.rightHeading, block.rightText, "0 0 0 12px")}</tr></table></div>`),
          text: [merge(block.leftHeading), merge(block.leftText), merge(block.rightHeading), merge(block.rightText)].filter(Boolean).join("\n\n") };
      }
      case "quote": {
        if (!block.text.trim() && !block.cite.trim()) return { html: "", text: "" };
        return { html: fullRow(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:8px 0 14px"><tr><td class="em-quote" bgcolor="${soft}" style="padding:26px 22px 22px;background:${soft};border-radius:22px"><p class="em-ink" style="margin:0;font-family:${font};font-size:23px;line-height:31px;letter-spacing:-0.02em;font-weight:600;color:${ink}">&ldquo;${multiline(block.text)}&rdquo;</p>${block.cite ? `<p class="em-muted" style="margin:14px 0 0;font-family:${font};font-size:15px;line-height:20px;color:${muted}">${esc(block.cite)}</p>` : ""}</td></tr></table>`),
          text: `"${merge(block.text)}"${block.cite ? ` - ${merge(block.cite)}` : ""}` };
      }
      case "event": {
        const btn = button(block.buttonLabel, block.buttonUrl);
        const when = [block.date, block.time].map(merge).filter(Boolean).join(" · ");
        const line = [when, merge(block.location)].filter(Boolean).map(escapeHtml).join("<br>");
        if (!block.title.trim() && !line && !btn.html) return { html: "", text: "" };
        return { html: card(`${row(dayTile(merge(block.date)), esc(block.title), line)}${btn.html ? `<div style="padding:0 16px 10px">${btn.html}</div>` : ""}`),
          text: [merge(block.title), when, merge(block.location), btn.text].filter(Boolean).join("\n") };
      }
      case "giving": {
        const btn = button(block.buttonLabel, block.buttonUrl);
        return { html: card(`<div class="em-pad" style="padding:24px 22px 20px">${block.heading ? h(2, block.heading) : ""}${block.text ? para(block.text, `color:${muted};`, "em-muted") : ""}${btn.html}</div>`),
          text: [merge(block.heading), merge(block.text), btn.text].filter(Boolean).join("\n") };
      }
      case "image": {
        const url = source(block.fileId, block.imageUrl), valid = httpsUrl(block.linkUrl), link = valid ? out(valid) : null;
        if (!url) return { html: "", text: "" };
        const tag = imageTag(url, altOf(block.alt, block.decorative), 600).replace('style="', 'style="border-radius:22px;');
        return { html: fullRow(`<div style="margin:0 0 14px">${link ? `<a href="${escapeHtml(link)}" target="_blank">${tag}</a>` : tag}</div>`),
          text: [block.alt.trim() && !block.decorative ? `[${merge(block.alt)}]` : "", link ?? ""].filter(Boolean).join(" ") };
      }
      case "video": {
        // Email cannot play video: a thumbnail with a play button that links to the video. The button is drawn with table cells (no image), over the thumbnail as a cell background (VML for Outlook).
        const thumb = source(block.fileId, block.thumbnailUrl), validVideo = httpsUrl(block.videoUrl), link = validVideo ? out(validVideo) : null;
        const label = merge(block.alt).trim() || sharedMessage("NewsletterEmail.watchVideo");
        const play = `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;border-radius:32px;background:${K.playBackdrop};color:${K.white};font-family:Arial,sans-serif;font-size:28px;line-height:64px;text-align:center">&#x25B6;</td></tr></table>`;
        let picture = "";
        if (thumb) {
          // The address ends up inside CSS url('...'): percent-encode everything that could close it or start another declaration.
          const u = escapeHtml(thumb.replace(/['"()\\;\s<>{}]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))), fallback = K.playFallback;
          const inner = link ? `<a href="${escapeHtml(link)}" target="_blank" aria-label="${escapeHtml(label)}" style="display:block;text-decoration:none">${play}</a>` : play;
          picture = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="em-video" background="${u}" bgcolor="${fallback}" align="center" valign="middle" height="320" title="${escapeHtml(label)}" style="height:320px;border-radius:22px;background-color:${fallback};background-image:url('${u}');background-size:cover;background-position:center">`
            + `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:600px;height:320px"><v:fill type="frame" src="${u}" color="${fallback}"/><v:textbox inset="0,0,0,0"><![endif]-->${inner}<!--[if gte mso 9]></v:textbox></v:rect><![endif]--></td></tr></table>`;
        }
        const watch = link ? `<p style="margin:10px 6px 0;font-family:${font};font-size:15px"><a href="${escapeHtml(link)}" class="em-brand" style="color:${primaryText};font-weight:600">${escapeHtml(sharedMessage("NewsletterEmail.watchVideo"))}</a></p>` : "";
        return { html: fullRow(`<div style="margin:0 0 14px">${picture}${block.caption ? para(block.caption, `margin:10px 6px 0;font-size:14px;color:${muted};`, "em-muted") : ""}${watch}</div>`),
          text: [merge(block.caption), link ? `${sharedMessage("NewsletterEmail.watchVideo")}: ${link}` : ""].filter(Boolean).join("\n") };
      }
      case "social": {
        const links = block.links.flatMap(link => { const url = httpsUrl(link.url); return url && link.label.trim() ? [{ label: merge(link.label), url: out(url) }] : []; });
        if (!links.length) return { html: "", text: "" };
        return { html: fullRow(`<p style="margin:12px 0 4px;text-align:center;font-family:${font};font-size:15px;line-height:56px">${links.map(l => `<a href="${escapeHtml(l.url)}" class="em-chip em-ink" style="display:inline-block;margin:0 4px;padding:0 18px;line-height:44px;border-radius:22px;background:${K.white};box-shadow:${K.shadow};color:${ink};font-weight:600;text-decoration:none">${escapeHtml(l.label)}</a>`).join("")}</p>`),
          text: links.map(l => `${l.label}: ${l.url}`).join("\n") };
      }
      case "divider": return { html: pad(`<hr class="em-rule" style="border:0;border-top:1px solid ${K.line};margin:18px 0">`), text: "---" };
      case "spacer": return { html: fullRow(`<div aria-hidden="true" style="height:${spacing[block.size]}px;line-height:${spacing[block.size]}px;font-size:1px">&nbsp;</div>`), text: "" };
      case "footer": return { html: block.note.trim() ? fullRow(`<p class="em-ink" style="margin:0;padding:12px 6px 4px;font-family:${font};font-size:17px;line-height:26px;color:${ink}">${multiline(block.note)}</p>`) : "", text: merge(block.note) };
    }
  }

  const coverUrl = doc.cover ? source(doc.cover.fileId, doc.cover.imageUrl) : null;
  const cover: Part = coverUrl && doc.cover ? { html: card(imageTag(coverUrl, altOf(doc.cover.alt, doc.cover.decorative), 600).replace("max-width:100%", "max-width:600px")),
    text: doc.cover.alt.trim() && !doc.cover.decorative ? `[${merge(doc.cover.alt)}]` : "" } : { html: "", text: "" };
  const rendered = [cover, ...doc.blocks.map(renderBlock)];
  const ministry = merge("{{ministryName}}");
  const address = brand.address.trim() || sharedMessage("NewsletterEmail.addressMissing");
  const unsubscribeLabel = sharedMessage("NewsletterEmail.unsubscribe");
  const counted = context.clicksCounted ? sharedMessage("NewsletterEmail.clicksCounted") : "";
  const countedHtml = counted ? `<p class="em-muted" style="margin:0 0 6px;font-family:${font};font-size:13px;line-height:20px;color:${muted}">${escapeHtml(counted)}</p>` : "";
  const footerHtml = `<tr><td class="em-pad" style="padding:26px 22px 34px;text-align:center"><p class="em-ink" style="margin:0 0 2px;font-family:${font};font-size:15px;line-height:22px;font-weight:600;color:${ink}">${escapeHtml(ministry)}</p><p class="em-muted" style="margin:0 0 6px;font-family:${font};font-size:13px;line-height:20px;color:${muted}">${escapeHtml(address).replace(/\r?\n/g, "<br>")}</p>${countedHtml}<p style="margin:0;font-family:${font};font-size:13px;line-height:20px"><a href="${escapeHtml(unsubscribe)}" class="em-muted" style="color:${muted};text-decoration:underline">${escapeHtml(unsubscribeLabel)}</a></p></td></tr>`;
  const footerText = `${ministry}\n${address}${counted ? `\n${counted}` : ""}\n${unsubscribeLabel}: ${unsubscribe}`;
  const preheader = context.preheader?.trim() ?? "";
  const hidden = preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${canvas}">${escapeHtml(preheader)}</div>` : "";
  const css = `@media only screen and (max-width:620px){.em-wrap{width:100%!important}.em-pad{padding-left:20px!important;padding-right:20px!important}.em-stack{display:block!important;width:100%!important;padding:0 0 14px!important}.em-btn{width:100%!important}}`
    + `@media (prefers-color-scheme:dark){.em-bg{background:${K.darkCanvas}!important}.em-card{background:${K.darkCard}!important;box-shadow:none!important}.em-chip{background:${K.darkCard}!important}.em-ink{color:${K.darkInk}!important}.em-quote{background:${K.darkQuote}!important}.em-rule{border-color:${K.darkBorder}!important}.em-brand{color:${readable(primary, K.darkCard)}!important}.em-line{border-color:${readable(primary, K.darkCard)}!important}.em-muted{color:${K.darkMuted}!important}}`;
  const html = `<!doctype html><html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]--><style>${css}</style></head>`
    + `<body class="em-bg" style="margin:0;padding:0;background:${canvas}">${hidden}<table role="presentation" class="em-bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${canvas}" style="background:${canvas}"><tr><td align="center" style="padding:10px 16px">`
    + `<table role="presentation" class="em-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;text-align:left">${rendered.map(p => p.html).join("")}${footerHtml}</table></td></tr></table></body></html>`;
  const text = [preheader, ...rendered.map(p => p.text), footerText].filter(Boolean).join("\n\n").trim();
  return { html, text, headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
}
