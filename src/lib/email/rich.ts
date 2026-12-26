/** The written text of a letter block: Tiptap JSON, kept to what an email can carry. */
import { z } from "zod";
import { sanitizeRichText, type RichBlock, type RichDoc, type RichInline } from "../rich-text";
import { httpsUrl } from "./schema";

/** Text blocks keep Tiptap JSON; formats the email cannot carry (strike, underline, unsafe links) are dropped, never rejected. */
function cleanInline(nodes: RichInline[] | undefined): RichInline[] {
  return (nodes ?? []).map(node => node.type === "hardBreak" ? node : { ...node, marks: (node.marks ?? []).filter(mark =>
    mark.type === "bold" || mark.type === "italic" || (mark.type === "link" && httpsUrl(mark.attrs.href) !== null)) });
}
function cleanBlocks(blocks: RichBlock[]): RichBlock[] {
  return blocks.map((block): RichBlock => {
    if (block.type === "paragraph" || block.type === "heading") return { ...block, content: cleanInline(block.content) } as RichBlock;
    if (block.type === "blockquote") return { ...block, content: cleanBlocks(block.content) };
    return { ...block, content: block.content.map(item => ({ ...item, content: cleanBlocks(item.content) })) } as RichBlock;
  });
}
export const richDoc = z.custom<RichDoc>().transform((value, ctx) => {
  const doc = sanitizeRichText(value);
  if (doc) return { type: "doc" as const, content: cleanBlocks(doc.content) };
  ctx.addIssue({ code: "custom", message: "Invalid text" });
  return z.NEVER;
});

const paragraph = (value: string): RichDoc => ({ type: "doc", content: [{ type: "paragraph", content: value ? [{ type: "text", text: value }] : [] }] });
export const richParagraphs = (...values: string[]): RichDoc => ({ type: "doc", content: values.map(value => paragraph(value).content[0]) });
