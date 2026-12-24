import { plainText, sanitizeRichText, type RichBlock, type RichDoc, type RichInline } from "../../lib/rich-text";
import { OfficeProviderError } from "./types";

/**
 * What a written message looks like when it leaves: the writing toolbar's document is checked against the allow list and turned into text and HTML here, so
 * the browser never hands the mailbox its own markup.
 */
const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const escapeText = (value: string) => esc(value).replace(/\n/g, "<br>");

function inline(node: RichInline) {
  if (node.type === "hardBreak") return "<br>";
  return (node.marks ?? []).reduce((out, mark) => mark.type === "link" ? `<a href="${esc(mark.attrs.href)}">${out}</a>`
    : mark.type === "bold" ? `<b>${out}</b>` : mark.type === "italic" ? `<i>${out}</i>` : mark.type === "strike" ? `<s>${out}</s>` : `<u>${out}</u>`, esc(node.text));
}
function block(node: RichBlock): string {
  if (node.type === "paragraph") return `<p>${(node.content ?? []).map(inline).join("")}</p>`;
  if (node.type === "heading") return `<h${node.attrs.level}>${(node.content ?? []).map(inline).join("")}</h${node.attrs.level}>`;
  if (node.type === "blockquote") return `<blockquote>${node.content.map(block).join("")}</blockquote>`;
  const tag = node.type === "bulletList" ? "ul" : "ol";
  return `<${tag}>${node.content.map((item) => `<li>${item.content.map(block).join("")}</li>`).join("")}</${tag}>`;
}

export function composed(content: { body: string; doc?: unknown }): { body: string; html?: string; doc?: RichDoc } {
  if (content.doc === undefined || content.doc === null) return { body: content.body };
  const doc = sanitizeRichText(content.doc);
  // An empty editor has a document with no content; anything else that does not pass the allow list is refused.
  if (!doc) throw new OfficeProviderError("INVALID_REQUEST");
  return { body: plainText(doc), html: doc.content.map(block).join(""), doc };
}
