import type { RowMarks } from "./rows";
/** What a block's own file is given to draw itself with: the ministry's colours and the drawn pieces shared by several blocks. Made by `renderEmail`. */
import type { ArtId, AvatarColor, Picture, Row } from "./schema";
import type { RichBlock } from "../rich-text";

export type Part = { html: string; text: string };
export type EmailKit = {
  font: string; ink: string; muted: string;
  /** For words that stand on the email's background, which a ministry may have made dark: ink, quiet ink and its colour. */
  bgInk: string; bgMuted: string; bgColorText: string;
  /** The ministry's colour: as picked, as a button's fill, and as text on a card. */
  primary: string; fill: string; bar: string; colorText: string;
  /** A pale wash of the ministry's colour (quotes, initials) and the plain border colour. */
  soft: string; linkText: string;
  preview: boolean; editing: boolean; sentDay: string;
  /** The types of the blocks around the one being drawn: margins that meet are counted once, as drawn. */
  before?: string; after?: string;
  /** The block before ends in a card. */
  afterCard(): boolean;
  /** In the editor, the mark that lets a text be typed where it stands; nothing in a sent email. */
  edit(field: string): string;
  merge(value: string): string; esc(value: string): string; multiline(value: string): string;
  /** Inline style of one piece of text. */
  line(size: number, height: number, weight?: number, colour?: string, extra?: string): string;
  p(value: string, style: string, classes?: string, field?: string): string;
  fullRow(inner: string): string; table(rows: string, attrs?: string, style?: string): string; card(inner: string, margin?: string): string;
  button(label: string, href: string, field?: string, align?: "center" | "left", onCanvas?: boolean): Part;
  /** A validated content link as it goes into the message. */
  link(url: string | undefined): string | null;
  source(fileId: string | undefined, link: string | undefined): string | null;
  /** The ministry's own picture, or the Harvest picture that stands in until there is one. */
  pictureOf(item: { fileId?: string; imageUrl?: string; art?: ArtId }): string | null;
  asset(name: string): string | null;
  alt(picture: Pick<Picture, "alt" | "decorative">): string;
  image(url: string, altHtml: string, width: number, attrs?: string, style?: string): string;
  logo: string | null;
  initials(name: string): string; circle(size: number, background: string, colour: string, words: string, classes?: string): string;
  person(name: string, role: string, picture: string | null, onSoft: boolean, color?: AvatarColor, nameField?: string): string;
  /** One card of rows; `arrows` adds one where a row opens something. */
  /** `marks` names the block's own fields that a single row's title and line come from, for the editor. */
  rows(items: readonly Row[], arrows: boolean, marks?: RowMarks): Part;
  /** Words over a picture, readable with pictures off. */
  overPicture(url: string | null, height: number, radius: number, label: string, inner: string, classes: string): string;
  rich(block: RichBlock): Part;
};
