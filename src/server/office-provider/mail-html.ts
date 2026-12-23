import { parseDocument } from "htmlparser2";
import type { ChildNode, Element } from "domhandler";

/**
 * A message's HTML, rebuilt from an allow list before it leaves the server: only the tags and attributes named here are written out, every text is
 * escaped, and nothing else (scripts, styles, forms, frames, event handlers, `javascript:` links, meta, base) survives. Remote pictures are not loaded:
 * their address is kept in `data-remote-src` until the reader asks for pictures. The result is drawn in a sandboxed frame without scripts, so this is
 * the second wall, not the only one.
 */
const tags = new Set(["p", "br", "div", "span", "a", "b", "i", "strong", "em", "u", "s", "strike", "sub", "sup", "small", "big", "ul", "ol", "li",
  "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "img", "hr", "pre", "code", "center", "font"]);
const voids = new Set(["br", "img", "hr"]);
/** Dropped with everything inside them; any other unknown tag is unwrapped (its text stays). */
const removed = new Set(["script", "style", "head", "title", "iframe", "frame", "frameset", "object", "embed", "applet", "form", "input", "button", "select", "textarea", "noscript", "template", "svg", "math", "base", "meta", "link"]);
const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const link = /^(https?:\/\/|mailto:)/i;
const dataImage = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;
const size = /^\d{1,4}%?$/;
const MAX_INPUT = 500_000, MAX_DEPTH = 100;

export type SafeMailHtml = { html: string; remoteImages: boolean };

export function safeMailHtml(input: string): SafeMailHtml {
  let remoteImages = false;
  const walk = (node: ChildNode, depth: number, quoted: boolean): string => {
    if (node.type === "text") return esc(node.data);
    if (node.type !== "tag" && node.type !== "script" && node.type !== "style") return "";
    const element = node as Element, name = element.name.toLowerCase();
    if (removed.has(name) || depth > MAX_DEPTH) return "";
    // Earlier mail quoted under a reply folds away (a <details> needs no script).
    const quote = !quoted && (name === "blockquote" || /(^|\s)gmail_quote(\s|$)/.test(element.attribs.class ?? ""));
    const inner = element.children.map((child) => walk(child, depth + 1, quoted || quote)).join("");
    const out = tags.has(name) ? `<${name}${attributes(name, element)}>${voids.has(name) ? "" : `${inner}</${name}>`}` : inner;
    return quote ? `<details class="quote"><summary>•••</summary>${out}</details>` : out;
  };
  const attributes = (name: string, element: Element) => {
    const a = element.attribs, out: string[] = [];
    if (name === "a") {
      const href = (a.href ?? "").trim();
      if (link.test(href)) out.push(`href="${esc(href)}"`, `target="_blank"`, `rel="nofollow noopener noreferrer ugc"`);
    }
    if (name === "img") {
      const src = (a.src ?? "").trim();
      if (dataImage.test(src)) out.push(`src="${esc(src)}"`);
      else if (/^https:\/\//i.test(src)) { remoteImages = true; out.push(`data-remote-src="${esc(src)}"`); }
      out.push(`alt="${esc(a.alt ?? "")}"`);
    }
    for (const key of ["width", "height", "colspan", "rowspan"]) if (a[key] && size.test(a[key])) out.push(`${key}="${a[key]}"`);
    if (a.align && /^(left|right|center|justify)$/i.test(a.align)) out.push(`align="${a.align.toLowerCase()}"`);
    return out.length ? ` ${out.join(" ")}` : "";
  };
  const document = parseDocument(input.slice(0, MAX_INPUT), { decodeEntities: true });
  return { html: (document.children as ChildNode[]).map((child) => walk(child, 0, false)).join(""), remoteImages };
}
