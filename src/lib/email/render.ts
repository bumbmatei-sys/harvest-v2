import { sharedMessage } from "../../i18n/errors";
import type { RichBlock, RichInline } from "../rich-text";
import { emailColors as K } from "./email-theme-registry";
import { defaultBrand, fontStacks, httpsUrl, radiusPx, type EmailBlock, type EmailDocument } from "./blocks";

export type RenderContext = { preheader?: string | null; firstName?: string; ministryName?: string; unsubscribe: string;
  /** Public address of each uploaded image (file id to URL), supplied by the server only for ready, public images. */
  images?: ReadonlyMap<string, string>;
  /** Editor preview only: lets uploaded images use this app's own (possibly http) origin. Never set on a send path. */
  preview?: boolean;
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

/** A heading part without a picture is a panel in the main colour. The editor draws from these same values, so it shows what is sent. */
export function heroPanel(primary: string, accent: string) {
  return { background: primary, ink: onColor(primary), accent, button: K.white, buttonInk: readable(primary, K.white) };
}

/** Email-safe HTML: tables, inline styles, 600px, bulletproof buttons, https-only links and images, and an unsubscribe + address footer that no block can remove. */
export function renderEmail(doc: EmailDocument, context: RenderContext) {
  const unsubscribe = httpsUrl(context.unsubscribe);
  if (!unsubscribe || /[<>]/.test(unsubscribe)) throw new Error("NEWSLETTER_UNSUBSCRIBE_UNAVAILABLE");
  const brand = { ...defaultBrand, ...doc.brand };
  const primary = clamp(brand.primary, K.defaultPrimary), accent = clamp(brand.accent, K.defaultAccent), canvas = clamp(brand.canvas, K.defaultCanvas);
  const font = fontStacks[brand.font] ?? fontStacks.helvetica;
  const ink = K.ink, muted = K.muted;
  // Brand colours used as text must read on the light card (and its tinted panels) and, through the dark-scheme classes below, on the dark one.
  const primaryText = readable(primary, tint(primary, 0.9)), accentText = readable(accent, K.white);
  const merge = (value: string) => value.replace(/\{\{(firstName|ministryName)\}\}/g, (_, key: "firstName" | "ministryName") =>
    context[key]?.trim() || sharedMessage(key === "firstName" ? "NewsletterEmail.fallbackFirstName" : "NewsletterEmail.fallbackMinistry"));
  const esc = (value: string) => escapeHtml(merge(value));
  const multiline = (value: string) => esc(value).replace(/\r?\n/g, "<br>");
  const radius = radiusPx[brand.buttonRadius] ?? 6;
  /** A validated content link as it goes into the message: the redirect address when clicks are counted, otherwise unchanged. */
  const out = (url: string) => context.track ? context.track(url) : url;

  const pad = (inner: string) => `<tr><td class="em-pad" style="padding:0 40px">${inner}</td></tr>`;
  const fullRow = (inner: string, style = "") => `<tr><td style="${style}">${inner}</td></tr>`;
  const h = (level: 1 | 2 | 3, value: string, extra = "", inkClass = "em-ink") => {
    const size = { 1: 32, 2: 24, 3: 18 }[level];
    return `<h${level} class="${inkClass}" style="margin:0 0 12px;font-family:${font};font-size:${size}px;line-height:${Math.round(size * 1.25)}px;font-weight:${level === 3 ? 700 : 600};color:${ink};${extra}">${esc(value)}</h${level}>`;
  };
  const para = (value: string, extra = "", inkClass = "em-ink") => value.trim()
    ? `<p class="${inkClass}" style="margin:0 0 16px;font-family:${font};font-size:16px;line-height:26px;color:${ink};${extra}">${multiline(value)}</p>` : "";

  /** Outlook-safe button: a VML round rectangle for Outlook, a padded anchor everywhere else. */
  function button(label: string, href: string, onPrimary = false, align: "left" | "center" = "left"): Part {
    const valid = httpsUrl(href), labelText = merge(label).trim();
    if (!valid || !labelText) return { html: "", text: "" };
    const url = out(valid);
    const solid = brand.buttonStyle === "solid" || onPrimary;
    const panel = heroPanel(primary, accent);
    const background = onPrimary ? panel.button : primary, fg = onPrimary ? panel.buttonInk : onColor(primary);
    const border = onPrimary ? panel.button : primary;
    const textColor = solid ? fg : primaryText, fill = solid ? background : "transparent";
    const arc = Math.min(50, Math.round(radius / 0.44));
    const html = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${align}" style="margin:8px 0 20px"><tr><td align="center"${solid ? ` bgcolor="${background}"` : ""} class="em-button${solid ? "" : " em-line"}" style="border-radius:${radius}px;border:2px solid ${border};background:${fill}">`
      + `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(url)}" style="height:48px;v-text-anchor:middle;width:220px" arcsize="${arc}%" strokecolor="${border}" ${solid ? `fillcolor="${background}"` : 'filled="f"'}><w:anchorlock/><center style="color:${textColor};font-family:${font};font-size:16px;font-weight:bold">${escapeHtml(labelText)}</center></v:roundrect><![endif]-->`
      + `<!--[if !mso]><!--><a href="${escapeHtml(url)}" target="_blank"${solid ? "" : ' class="em-brand"'} style="display:inline-block;padding:13px 28px;font-family:${font};font-size:16px;line-height:20px;font-weight:600;color:${textColor};text-decoration:none;border-radius:${radius}px">${escapeHtml(labelText)}</a><!--<![endif]-->`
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
  const image = (src: string, altText: string, fileId?: string, decorative?: boolean) => {
    const url = source(fileId, src);
    return url ? imageTag(url, altOf(altText, decorative), 520) : "";
  };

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

  function renderBlock(block: EmailBlock): Part {
    switch (block.type) {
      case "header": {
        const logo = brand.logoUrl && block.showLogo ? httpsUrl(brand.logoUrl) : null;
        const title = merge(block.title).trim() || context.ministryName?.trim() || "";
        const inner = `${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(title)}" height="40" style="display:inline-block;height:40px;width:auto;border:0;vertical-align:middle;margin-right:12px">` : ""}<span class="em-brand" style="font-family:${font};font-size:18px;font-weight:700;letter-spacing:0.02em;color:${primaryText};vertical-align:middle">${escapeHtml(title)}</span>`;
        return { html: fullRow(`<div class="em-pad" style="padding:28px 40px 20px;text-align:${block.align}">${inner}</div>`), text: title.toUpperCase() };
      }
      case "hero": {
        const img = image(block.imageUrl, block.alt, block.fileId, block.decorative), btn = button(block.buttonLabel, block.buttonUrl, !img);
        // A button part nobody filled in is not sent as an empty panel.
        if (!img && !btn.html && !block.heading.trim() && !block.text.trim()) return { html: "", text: "" };
        const panel = heroPanel(primary, accent), light = `color:${panel.ink};`;
        const body = `${block.heading ? h(1, block.heading, img ? "" : light, img ? "em-ink" : "em-on-brand") : ""}${block.text ? para(block.text, img ? "" : light, img ? "em-ink" : "em-on-brand") : ""}${btn.html}`;
        const html = img ? fullRow(`${img}<div class="em-pad" style="padding:28px 40px 4px">${body}</div>`)
          : fullRow(`<div class="em-pad em-hero" style="padding:52px 40px 28px;background:${panel.background};text-align:left"><div style="width:44px;height:3px;background:${panel.accent};margin:0 0 24px"></div>${body}</div>`, `background:${panel.background}`);
        return { html, text: [merge(block.heading), merge(block.text), btn.text].filter(Boolean).join("\n") };
      }
      case "text": {
        const parts = block.doc.content.map(rich);
        // A part nobody wrote in takes no room in the email.
        if (parts.every(p => !p.text.trim() && !/<(img|hr|li)\b/.test(p.html))) return { html: "", text: "" };
        return { html: pad(`<div style="padding-top:16px">${parts.map(p => p.html).join("")}</div>`), text: parts.map(p => p.text).filter(Boolean).join("\n\n") };
      }
      case "imageText": {
        const img = image(block.imageUrl, block.alt, block.fileId, block.decorative);
        const copy = `${block.heading ? h(3, block.heading) : ""}${para(block.text)}`;
        const media = `<td class="em-stack" width="45%" valign="top" style="padding:${block.side === "left" ? "0 20px 0 0" : "0 0 0 20px"}">${img}</td>`;
        const words = `<td class="em-stack" width="${img ? 55 : 100}%" valign="top">${copy}</td>`;
        return { html: pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0"><tr>${img ? (block.side === "left" ? media + words : words + media) : words}</tr></table>`),
          text: [merge(block.heading), merge(block.text), block.alt && img && !block.decorative ? `[${merge(block.alt)}]` : ""].filter(Boolean).join("\n") };
      }
      case "columns": {
        const col = (heading: string, copy: string, gap: string) => `<td class="em-stack" width="50%" valign="top" style="padding:${gap}">${heading ? h(3, heading) : ""}${para(copy, "font-size:15px;line-height:24px;")}</td>`;
        return { html: pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0"><tr>${col(block.leftHeading, block.leftText, "0 14px 0 0")}${col(block.rightHeading, block.rightText, "0 0 0 14px")}</tr></table>`),
          text: [merge(block.leftHeading), merge(block.leftText), merge(block.rightHeading), merge(block.rightText)].filter(Boolean).join("\n\n") };
      }
      case "quote": {
        if (!block.text.trim() && !block.cite.trim()) return { html: "", text: "" };
        return { html: pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0"><tr><td class="em-quote" style="padding:24px 28px;background:${tint(accent, 0.86)};border-left:4px solid ${accent}"><p class="em-ink" style="margin:0;font-family:${font};font-size:22px;line-height:32px;font-style:italic;color:${ink}">&ldquo;${multiline(block.text)}&rdquo;</p>${block.cite ? `<p class="em-muted" style="margin:12px 0 0;font-family:${font};font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:${muted}">${esc(block.cite)}</p>` : ""}</td></tr></table>`),
          text: `"${merge(block.text)}"${block.cite ? ` - ${merge(block.cite)}` : ""}` };
      }
      case "event": {
        const btn = button(block.buttonLabel, block.buttonUrl);
        const when = [block.date, block.time].map(merge).filter(Boolean).join(" · ");
        return { html: pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0"><tr><td class="em-card" style="padding:24px 28px;border:1px solid ${tint(primary, 0.7)};border-top:4px solid ${primary};background:${K.white}"><p class="em-accent" style="margin:0 0 6px;font-family:${font};font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${accentText}">${escapeHtml(when)}</p>${h(2, block.title)}${block.location ? para(block.location, `color:${muted};margin-bottom:8px;`, "em-muted") : ""}${btn.html}</td></tr></table>`),
          text: [merge(block.title), when, merge(block.location), btn.text].filter(Boolean).join("\n") };
      }
      case "giving": {
        const btn = button(block.buttonLabel, block.buttonUrl, false, "center");
        return { html: pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0"><tr><td class="em-card" align="center" style="padding:32px 28px;background:${tint(primary, 0.9)};text-align:center">${block.heading ? h(2, block.heading, "text-align:center;") : ""}${block.text ? para(block.text, "text-align:center;") : ""}${btn.html}</td></tr></table>`),
          text: [merge(block.heading), merge(block.text), btn.text].filter(Boolean).join("\n") };
      }
      case "image": {
        const url = source(block.fileId, block.imageUrl), valid = httpsUrl(block.linkUrl), link = valid ? out(valid) : null;
        if (!url) return { html: "", text: "" };
        const tag = imageTag(url, altOf(block.alt, block.decorative), 520);
        return { html: pad(`<div style="margin:20px 0">${link ? `<a href="${escapeHtml(link)}" target="_blank">${tag}</a>` : tag}</div>`),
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
          picture = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="em-video" background="${u}" bgcolor="${fallback}" align="center" valign="middle" height="293" title="${escapeHtml(label)}" style="height:293px;background-color:${fallback};background-image:url('${u}');background-size:cover;background-position:center">`
            + `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:520px;height:293px"><v:fill type="frame" src="${u}" color="${fallback}"/><v:textbox inset="0,0,0,0"><![endif]-->${inner}<!--[if gte mso 9]></v:textbox></v:rect><![endif]--></td></tr></table>`;
        }
        const watch = link ? `<p style="margin:12px 0 0;font-family:${font};font-size:15px"><a href="${escapeHtml(link)}" class="em-brand" style="color:${primaryText};font-weight:600">${escapeHtml(sharedMessage("NewsletterEmail.watchVideo"))}</a></p>` : "";
        return { html: pad(`<div style="margin:20px 0">${picture}${block.caption ? para(block.caption, `margin-top:10px;font-size:14px;color:${muted};`, "em-muted") : ""}${watch}</div>`),
          text: [merge(block.caption), link ? `${sharedMessage("NewsletterEmail.watchVideo")}: ${link}` : ""].filter(Boolean).join("\n") };
      }
      case "social": {
        const links = block.links.flatMap(link => { const url = httpsUrl(link.url); return url && link.label.trim() ? [{ label: merge(link.label), url: out(url) }] : []; });
        if (!links.length) return { html: "", text: "" };
        return { html: pad(`<p style="margin:16px 0;text-align:center;font-family:${font};font-size:14px">${links.map(l => `<a href="${escapeHtml(l.url)}" class="em-brand" style="color:${primaryText};text-decoration:underline;margin:0 10px">${escapeHtml(l.label)}</a>`).join("")}</p>`),
          text: links.map(l => `${l.label}: ${l.url}`).join("\n") };
      }
      case "divider": return { html: pad(`<hr style="border:0;border-top:1px solid ${tint(primary, 0.75)};margin:24px 0">`), text: "---" };
      case "spacer": return { html: fullRow(`<div aria-hidden="true" style="height:${spacing[block.size]}px;line-height:${spacing[block.size]}px;font-size:1px">&nbsp;</div>`), text: "" };
      case "footer": return { html: block.note.trim() ? pad(`<p class="em-ink" style="margin:20px 0 0;text-align:center;font-family:${font};font-size:15px;line-height:24px;color:${ink}">${multiline(block.note)}</p>`) : "", text: merge(block.note) };
    }
  }

  const coverUrl = doc.cover ? source(doc.cover.fileId, doc.cover.imageUrl) : null;
  const cover: Part = coverUrl && doc.cover ? { html: fullRow(imageTag(coverUrl, altOf(doc.cover.alt, doc.cover.decorative), 600).replace("max-width:100%", "max-width:600px")),
    text: doc.cover.alt.trim() && !doc.cover.decorative ? `[${merge(doc.cover.alt)}]` : "" } : { html: "", text: "" };
  const rendered = [cover, ...doc.blocks.map(renderBlock)];
  const ministry = merge("{{ministryName}}");
  const address = brand.address.trim() || sharedMessage("NewsletterEmail.addressMissing");
  const unsubscribeLabel = sharedMessage("NewsletterEmail.unsubscribe");
  const counted = context.clicksCounted ? sharedMessage("NewsletterEmail.clicksCounted") : "";
  const countedHtml = counted ? `<p class="em-muted" style="margin:0 0 6px;font-family:${font};font-size:13px;line-height:20px;color:${muted}">${escapeHtml(counted)}</p>` : "";
  const footerHtml = `<tr><td class="em-pad" style="padding:28px 40px 36px;text-align:center"><p class="em-muted" style="margin:0 0 6px;font-family:${font};font-size:13px;line-height:20px;color:${muted}">${escapeHtml(ministry)}</p><p class="em-muted" style="margin:0 0 6px;font-family:${font};font-size:13px;line-height:20px;color:${muted}">${escapeHtml(address).replace(/\r?\n/g, "<br>")}</p>${countedHtml}<p style="margin:0;font-family:${font};font-size:13px;line-height:20px"><a href="${escapeHtml(unsubscribe)}" class="em-muted" style="color:${muted};text-decoration:underline">${escapeHtml(unsubscribeLabel)}</a></p></td></tr>`;
  const footerText = `${ministry}\n${address}${counted ? `\n${counted}` : ""}\n${unsubscribeLabel}: ${unsubscribe}`;
  const preheader = context.preheader?.trim() ?? "";
  const hidden = preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${canvas}">${escapeHtml(preheader)}</div>` : "";
  const css = `@media only screen and (max-width:620px){.em-wrap{width:100%!important}.em-pad{padding-left:20px!important;padding-right:20px!important}.em-stack{display:block!important;width:100%!important;padding:0 0 12px!important}.em-hero{padding-top:36px!important}}`
    + `@media (prefers-color-scheme:dark){.em-bg{background:${K.darkCanvas}!important}.em-shell{background:${K.darkCard}!important}.em-ink{color:${K.darkInk}!important}.em-card{background:${K.darkPanel}!important;border-color:${K.darkBorder}!important}.em-quote{background:${K.darkQuote}!important}.em-brand{color:${readable(primary, K.darkPanel)}!important}.em-line{border-color:${readable(primary, K.darkPanel)}!important}.em-accent{color:${readable(accent, K.darkPanel)}!important}.em-muted{color:${K.darkMuted}!important}}`;
  const html = `<!doctype html><html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]--><style>${css}</style></head>`
    + `<body class="em-bg" style="margin:0;padding:0;background:${canvas}">${hidden}<table role="presentation" class="em-bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${canvas}" style="background:${canvas}"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" class="em-wrap em-shell" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${K.white}" style="width:600px;max-width:600px;background:${K.white}">${rendered.map(p => p.html).join("")}${footerHtml}</table></td></tr></table></body></html>`;
  const text = [preheader, ...rendered.map(p => p.text), footerText].filter(Boolean).join("\n\n").trim();
  return { html, text, headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
}
