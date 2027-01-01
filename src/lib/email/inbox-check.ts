import { blockLinks, blockPictures, httpsUrl, type EmailBlock, type EmailDocument } from "./blocks";

export type CheckLevel = "pass" | "warn" | "fail";
export type InboxCheck = { id: "subject" | "preview" | "address" | "unsubscribe" | "imageAlt" | "links" | "content"; level: CheckLevel; count?: number };

const brokenLinks = (block: EmailBlock) => blockLinks(block).filter((link) => link.label.trim() && !httpsUrl(link.url)).length;
/** The first block the "links" check fails on, for the way to it. */
export const blockToFix = (blocks: readonly EmailBlock[]) => blocks.find((block) => brokenLinks(block) > 0);

/** Simple deterministic checks, run locally. No external service sees the message. */
export function inboxCheck(input: { subject: string; preheader: string | null | undefined; doc: EmailDocument }): InboxCheck[] {
  const subject = input.subject.trim(), { doc } = input;
  const checks: InboxCheck[] = [];
  checks.push({ id: "subject", level: !subject ? "fail" : subject.length > 60 ? "warn" : "pass" });
  checks.push({ id: "preview", level: input.preheader?.trim() ? "pass" : "warn" });
  checks.push({ id: "address", level: doc.brand?.address?.trim() ? "pass" : "fail" });
  // The unsubscribe link is appended by the renderer to every message; the check records that it cannot be missing.
  checks.push({ id: "unsubscribe", level: "pass" });
  const missingAlt = doc.blocks.reduce((sum, block) => sum + blockPictures(block).filter(p => (p.imageUrl || p.fileId) && !p.decorative && !p.alt.trim()).length, 0)
    + (doc.cover && (doc.cover.imageUrl || doc.cover.fileId) && !doc.cover.decorative && !doc.cover.alt.trim() ? 1 : 0);
  checks.push({ id: "imageAlt", level: missingAlt ? "warn" : "pass", count: missingAlt });
  const broken = doc.blocks.reduce((sum, block) => sum + brokenLinks(block), 0);
  checks.push({ id: "links", level: broken ? "fail" : "pass", count: broken });
  const hasWords = doc.blocks.some(block => block.type === "text" ? block.doc.content.length > 0 : block.type === "hero" ? !!block.heading.trim() : block.type === "quote" ? !!block.text.trim() : block.type !== "header" && block.type !== "divider" && block.type !== "spacer" && block.type !== "footer");
  checks.push({ id: "content", level: hasWords ? "pass" : "fail" });
  return checks;
}
export const inboxReady = (checks: readonly InboxCheck[]) => checks.every(check => check.level !== "fail");
