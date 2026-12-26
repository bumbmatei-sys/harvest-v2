/** Words with merge tags, on the canvas. While a part is chosen each tag stands as one fixed pill showing the name it will take (the ministry's own),
 *  and what is typed around it is stored with the tag again, never with a name. */
export type Tag = "firstName" | "ministryName";
/** Invisible marks around a name the renderer was given for a tag, so its place can be found again in the drawn text. */
const opening: Record<Tag, string> = { firstName: "\u2061", ministryName: "\u2062" }, closing = "\u2064";
export const marked = (tag: Tag, name: string) => `${opening[tag]}${name}${closing}`;
const found = /([\u2061\u2062])([^\u2064]*)\u2064/g;

function pill(tag: Tag, name: string) {
  const span = document.createElement("span");
  span.textContent = name; span.contentEditable = "false"; span.dataset.tag = tag;
  span.style.cssText = "display:inline-block;padding:0 0.35em;border-radius:99px;background:color-mix(in srgb,currentColor 12%,transparent)";
  return span;
}

/** Turns every marked name under `root` into its pill. */
export function drawPills(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), texts: Text[] = [];
  while (walker.nextNode()) if (/[\u2061\u2062]/.test(walker.currentNode.nodeValue!)) texts.push(walker.currentNode as Text);
  for (const node of texts) {
    const value = node.nodeValue!, parts: (string | Node)[] = [];
    let at = 0;
    for (const match of value.matchAll(found)) {
      parts.push(value.slice(at, match.index), pill(match[1] === opening.firstName ? "firstName" : "ministryName", match[2]!));
      at = match.index + match[0].length;
    }
    node.replaceWith(...parts, value.slice(at));
  }
}

/** What an edited text says, as it is stored. */
export function readText(element: Element) {
  const read = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue!.replace(/[\u2061-\u2064]/g, "").replace(/\u00a0/g, " ");
    const one = node as HTMLElement;
    if (one.dataset.tag) return `{{${one.dataset.tag}}}`;
    return one.tagName === "BR" ? "\n" : [...one.childNodes].map(read).join("");
  };
  return [...element.childNodes].map(read).join("").replace(/\n$/, "");
}

/** Draws stored words into an edited text, tags as pills. */
export function writeText(element: Element, value: string, names: Record<Tag, string>) {
  element.replaceChildren();
  value.split("\n").forEach((line, index) => {
    if (index) element.append(document.createElement("br"));
    element.append(line.replace(/\{\{(firstName|ministryName)\}\}/g, (_, tag: Tag) => marked(tag, names[tag])));
  });
  drawPills(element);
}

export function caretToEnd(element: HTMLElement) {
  element.focus({ preventScroll: true });
  const range = document.createRange(), selection = window.getSelection();
  range.selectNodeContents(element); range.collapse(false);
  selection?.removeAllRanges(); selection?.addRange(range);
}
