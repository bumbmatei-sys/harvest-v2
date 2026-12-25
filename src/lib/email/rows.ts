/** The one card of rows shared by the list blocks: a date, a coloured icon tile, a picture or nothing, then a title, a line and an arrow. */
import { emailColors as K } from "./email-theme-registry";
import type { EmailKit, Part } from "./kit";
import type { Row, RowColor, RowIcon } from "./schema";

/** The white glyph drawn on a coloured tile. */
export const rowIconFiles: Record<RowIcon, string> = { check: "icon-check.png", pin: "icon-pin.png", person: "icon-person.png", people: "icon-people.png", heart: "icon-heart.png", book: "icon-book.png", bowl: "icon-bowl.png", box: "icon-box.png", home: "icon-home.png", clock: "icon-clock.png", car: "icon-car.png", calendar: "icon-calendar.png" };
export const rowColours: Record<RowColor, string> = { green: K.tileGreen, orange: K.tileOrange, violet: K.tileViolet, teal: K.tileTeal, blue: K.tileBlue, red: K.day, grey: K.tileGrey };

type Tools = Pick<EmailKit, "font" | "ink" | "muted" | "table" | "card" | "line" | "edit" | "merge" | "esc" | "multiline" | "link" | "pictureOf" | "alt" | "asset">;

/** The arrow of a row that opens something. */
const chevron = "\u203a";

export function rowTiles({ font, ink, muted, table, card, line, edit, merge, esc, multiline, link, pictureOf, alt, asset }: Tools) {
  const box = (background: string, inner: string, extra = "") => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="48" height="52" bgcolor="${background}" style="width:48px;height:52px;border-radius:14px;background:${background};color:${K.white};font-family:${font};text-align:center;${extra}">${inner}</td></tr></table>`;
  /** The red day tile, from a written date ("Sun 27", "Saturday, January 9"); a plain calendar mark when it names no day. */
  function dayTile(date: string) {
    const day = /\b([12]?\d|3[01])\b/.exec(date)?.[1], weekday = /\b(sun|mon|tue|wed|thu|fri|sat)/i.exec(date)?.[1];
    return box(K.day, day ? `${weekday ? `<span style="display:block;font-size:12px;letter-spacing:0.02em">${esc(weekday.toUpperCase())}</span>` : ""}<span style="display:block;font-size:21px">${day}</span>`
      : weekday ? `<span style="font-size:15px">${esc(weekday.toUpperCase())}</span>` : `<span style="font-size:22px">&#x25A6;</span>`, "font-weight:700;line-height:1.1");
  }
  function front(item: Row, icons: Record<RowIcon, string>): { html: string; width: number } {
    if (item.front === "date") return { html: dayTile(merge(item.day ?? "")), width: 48 };
    if (item.front === "icon") {
      const glyph = asset(icons[item.icon ?? "check"]);
      return { html: box(rowColours[item.color ?? "teal"], glyph ? `<img src="${esc(glyph)}" alt="" width="24" height="24" style="display:inline-block;width:24px;height:24px;border:0">` : ""), width: 48 };
    }
    const picture = item.front === "picture" ? pictureOf(item) : null;
    return picture ? { html: `<img src="${esc(picture)}" alt="${alt({ alt: item.alt ?? "", decorative: item.decorative })}" width="92" height="76" style="display:block;font-family:${font};font-size:12px;color:${muted};aspect-ratio:auto;width:92px;height:76px;object-fit:cover;border-radius:14px;border:0">`, width: 92 } : { html: "", width: 0 };
  }
  return (items: readonly Row[], arrows: boolean, icons: Record<RowIcon, string>): Part => {
    const shown = items.filter((item) => item.title.trim() || item.detail?.trim());
    if (!shown.length) return { html: "", text: "" };
    const text: string[] = [];
    const inner = shown.map((item, index) => {
      const url = link(item.url), tile = front(item, icons), title = esc(item.title), at = items.indexOf(item);
      text.push([[item.front === "date" ? merge(item.day ?? "") : "", merge(item.title), merge(item.detail ?? "")].filter(Boolean).join(" · "), url].filter(Boolean).join(": "));
      const name = `<p class="em-ink"${edit(`items.${at}.title`)} style="${line(16.5, 21, 600, ink, "letter-spacing:-0.01em")}">${url ? `<a href="${esc(url)}" class="em-ink" style="color:${ink};text-decoration:none">${title}</a>` : title}</p>`;
      const detail = item.detail?.trim() ? `<p class="em-muted"${edit(`items.${at}.detail`)} style="${line(14.5, 20, 400, muted, "margin-top:2px")}">${multiline(item.detail)}</p>` : "";
      const arrow = arrows && url ? `<td width="20" valign="middle" style="padding:0 16px 0 0"><a href="${esc(url)}" class="em-muted" style="font-family:${font};font-size:22px;color:${muted};text-decoration:none">${chevron}</a></td>` : "";
      // The line between stops short of what stands in front.
      const rule = index ? `<tr><td colspan="3" style="font-size:0;line-height:0;padding:0 16px 0 ${tile.width ? tile.width + 30 : 18}px">${table(`<tr><td class="em-rule" style="border-top:1px solid ${K.line};font-size:0;line-height:0;height:1px">&nbsp;</td></tr>`)}</td></tr>` : "";
      const cell = tile.html ? `<td width="${tile.width}" valign="middle" style="width:${tile.width}px;padding:13px 0 13px 16px">${tile.html}</td>` : "";
      return `${rule}<tr>${cell}<td valign="middle"${tile.html ? "" : ' colspan="2"'} style="padding:13px 12px 13px ${tile.html ? 14 : 18}px">${name}${detail}</td>${arrow}</tr>`;
    }).join("");
    return { html: card(table(inner)), text: text.join("\n") };
  };
}
