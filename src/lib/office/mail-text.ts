/** The first words of a message for a list row or a folded line: what was written, without the quoted history under it. */
export function previewText(body: string, html?: string) {
  const own = body.split("\n").filter((line) => !line.startsWith(">")).join(" ").trim();
  const text = own || (html ?? "").replace(/<details class="quote">[\s\S]*<\/details>|<blockquote\b[\s\S]*<\/blockquote>/gi, " ")
    .replace(/<\/?(?:p|div|br|h[1-6]|li|tr|td|table)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, "");
  return text.replace(/\s+/g, " ").replace(/ ([.,;:!?])/g, "$1").trim();
}
