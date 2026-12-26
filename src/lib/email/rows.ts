/** The one card of rows shared by the list blocks: a date, a coloured icon tile, a picture or nothing, then a title, a line and an arrow. */
import { emailColors as K } from "./email-theme-registry";
import type { EmailKit, Part } from "./kit";
import type { Row, RowColor, RowIcon } from "./schema";

/** The white glyph drawn on a coloured tile. */
export const rowIconFiles: Record<RowIcon, string> = { check: "icon-check.png", pin: "icon-pin.png", person: "icon-person.png", people: "icon-people.png", heart: "icon-heart.png", book: "icon-book.png", bowl: "icon-bowl.png", box: "icon-box.png", home: "icon-home.png", clock: "icon-clock.png", car: "icon-car.png", calendar: "icon-calendar.png" };
export const rowColours: Record<RowColor, string> = { green: K.tileGreen, orange: K.tileOrange, violet: K.tileViolet, teal: K.tileTeal, blue: K.tileBlue, red: K.day, grey: K.tileGrey };

type Tools = Pick<EmailKit, "font" | "ink" | "muted" | "table" | "card" | "line" | "edit" | "merge" | "esc" | "multiline" | "link" | "pictureOf" | "alt" | "asset">;

const weekdays = "(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|urday|s|r|rs|rsday)?";
const months = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const number = "([12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?(?![\\d:/])";
/**
 * What a typed date can put on a day tile. A day number only when it is clearly the day (alone, after a weekday or beside a month name),
 * never from "12/24" or "9:00". `whole` says the tile shows everything that was typed; otherwise the words are printed in the row too.
 */
export function readDay(date: string) {
  const short = new RegExp(`^\\s*(?:\\b${weekdays}\\b[\\s,.]*)?(?:(?<![\\d:/])${number})?[\\s.]*$`, "i").exec(date);
  const day = short?.[2] ?? new RegExp(`\\b${months}\\s+${number}`, "i").exec(date)?.[1] ?? new RegExp(`(?<![\\d:/])${number}\\s+(?:of\\s+)?${months}(?![a-z])`, "i").exec(date)?.[1];
  const weekday = new RegExp(`\\b${weekdays}\\b`, "i").exec(date)?.[1];
  return { day: day ? String(Number(day)) : undefined, weekday, whole: Boolean(short) };
}

/** Where an editor types a row's words, when they are a block's own fields and not a list's rows. */
export type RowMarks = { title?: string; detail?: string };

/** The arrow of a row that opens something. */
const chevron = "\u203a";

export function rowTiles({ font, ink, muted, table, card, line, edit, merge, esc, multiline, link, pictureOf, alt, asset }: Tools) {
  const box = (background: string, inner: string, extra = "") => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="48" height="52" bgcolor="${background}" style="width:48px;height:52px;border-radius:14px;background:${background};color:${K.white};font-family:${font};text-align:center;${extra}">${inner}</td></tr></table>`;
  /** The red day tile; a plain calendar mark when the date names neither a day nor a weekday. */
  function dayTile(date: string) {
    const { day, weekday } = readDay(date);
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
  return (items: readonly Row[], arrows: boolean, icons: Record<RowIcon, string>, marks?: RowMarks): Part => {
    // A row is kept for anything in it that can be seen: a title, a line, a typed date or a picture.
    const shown = items.filter((item) => item.title.trim() || item.detail?.trim() || item.front === "date" && item.day?.trim() || item.front === "picture" && pictureOf(item));
    if (!shown.length) return { html: "", text: "" };
    const text: string[] = [];
    const inner = shown.map((item, index) => {
      const url = link(item.url), tile = front(item, icons), title = esc(item.title), at = items.indexOf(item);
      text.push([[item.front === "date" ? merge(item.day ?? "") : "", merge(item.title), merge(item.detail ?? "")].filter(Boolean).join(" · "), url].filter(Boolean).join(": "));
      const name = `<p class="em-ink"${marks ? marks.title ? edit(marks.title) : "" : edit(`items.${at}.title`)} style="${line(16.5, 21, 600, ink, "letter-spacing:-0.01em")}">${url ? `<a href="${esc(url)}" class="em-ink" style="color:${ink};text-decoration:none">${title}</a>` : title}</p>`;
      // Words the tile cannot show ("Christmas Eve", the month of "January 9") lead the row's line, as typed. Such a line is not typed over in place.
      const typed = item.front === "date" && item.day?.trim() && !readDay(merge(item.day)).whole ? item.day.trim() : "";
      const words = [typed, item.detail?.trim() ? item.detail : ""].filter(Boolean).join(", ");
      const detail = words ? `<p class="em-muted"${typed ? "" : marks ? marks.detail ? edit(marks.detail) : "" : edit(`items.${at}.detail`)} style="${line(14.5, 20, 400, muted, "margin-top:2px")}">${multiline(words)}</p>` : "";
      const arrow = arrows && url ? `<td width="20" valign="middle" style="padding:0 16px 0 0"><a href="${esc(url)}" class="em-muted" style="font-family:${font};font-size:22px;color:${muted};text-decoration:none">${chevron}</a></td>` : "";
      // The line between stops short of what stands in front.
      const rule = index ? `<tr><td colspan="3" style="font-size:0;line-height:0;padding:0 16px 0 ${tile.width ? tile.width + 30 : 18}px">${table(`<tr><td class="em-rule" style="border-top:1px solid ${K.line};font-size:0;line-height:0;height:1px">&nbsp;</td></tr>`)}</td></tr>` : "";
      const cell = tile.html ? `<td width="${tile.width}" valign="middle" style="width:${tile.width}px;padding:13px 0 13px 16px">${tile.html}</td>` : "";
      return `${rule}<tr>${cell}<td valign="middle"${tile.html ? "" : ' colspan="2"'} style="padding:13px 12px 13px ${tile.html ? 14 : 18}px">${name}${detail}</td>${arrow}</tr>`;
    }).join("");
    return { html: card(table(inner)), text: text.join("\n") };
  };
}
