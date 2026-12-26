/** Words with merge tags, on the canvas. While a part is chosen each tag stands as one fixed pill showing the name it will take (the ministry's own),
 *  and what is typed around it is stored with the tag again, never with a name. */
export type Tag = "firstName" | "ministryName";
/** Invisible marks around a name the renderer was given for a tag, so its place can be found again in the drawn text. */
const opening: Record<Tag, string> = { firstName: "\u2061", ministryName: "\u2062" }, closing = "\u2064";
export const marked = (tag: Tag, name: string) => `${opening[tag]}${name}${closing}`;
const found = /([\u2061\u2062])([^\u2064]*)\u2064/g;
/** A space with no width: a place for the cursor, never stored. */
const nowhere = "\u200b";

function pill(tag: Tag, name: string) {
  const span = document.createElement("span");
  span.textContent = name; span.contentEditable = "false"; span.dataset.tag = tag;
  span.style.cssText = "display:inline;padding:0 0.35em;border-radius:99px;background:color-mix(in srgb,currentColor 12%,transparent)";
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
    const rest = value.slice(at);
    node.replaceWith(...parts, rest);
    // A cursor put after a pill with nothing behind it lands inside the pill, where nothing can be typed: give it somewhere to stand.
    for (const part of parts) if (part instanceof HTMLElement && !part.nextSibling?.textContent) part.after(nowhere);
  }
}

/** What an edited text says, as it is stored. */
export function readText(element: Element) {
  const read = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue!.replace(/[\u200b\u2061-\u2064]/g, "").replace(/\u00a0/g, " ");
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

/** A tag is one fixed thing: a cursor put inside its pill (by a tap or an arrow) could not type there, so it goes just past it. */
export function leavePill(root: Element) {
  const selection = window.getSelection(), at = selection?.anchorNode;
  if (!selection?.isCollapsed || !at || !root.contains(at)) return;
  const pill = (at instanceof Element ? at : at.parentElement)?.closest("[data-tag]");
  if (!pill || !root.contains(pill)) return;
  if (pill.nextSibling?.nodeType !== Node.TEXT_NODE) pill.after(nowhere);
  const next = pill.nextSibling!;
  selection.collapse(next, next.nodeValue!.startsWith(nowhere) ? 1 : 0);
}

/** Puts the cursor after the first `offset` characters of the stored words. */
export function caretAt(element: HTMLElement, offset: number) {
  let left = offset;
  const range = document.createRange(), selection = window.getSelection();
  element.focus({ preventScroll: true });
  range.selectNodeContents(element); range.collapse(false);
  for (const node of element.childNodes) {
    const size = readText({ childNodes: [node] } as unknown as Element).length || (node.nodeName === "BR" ? 1 : 0);
    if (left > size) { left -= size; continue; }
    if (node.nodeType === Node.TEXT_NODE) range.setStart(node, Math.min(left, node.nodeValue!.length));
    else if (left) range.setStartAfter(node); else range.setStartBefore(node);
    range.collapse(true);
    break;
  }
  selection?.removeAllRanges(); selection?.addRange(range);
}

export function caretToEnd(element: HTMLElement) {
  element.focus({ preventScroll: true });
  const range = document.createRange(), selection = window.getSelection();
  range.selectNodeContents(element); range.collapse(false);
  selection?.removeAllRanges(); selection?.addRange(range);
}
