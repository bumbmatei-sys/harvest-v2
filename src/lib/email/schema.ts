/** What the block schemas share: safe links, short texts, pictures and the one row every list block is made of. */
import { z } from "zod";

export function httpsUrl(value: string) {
  if (value.length > 2000 || /[\s\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export const optionalUrl = z.string().max(2000).refine(value => value === "" || httpsUrl(value) !== null, "HTTPS link required")
  .transform(value => value === "" ? "" : httpsUrl(value)!);
export const text = (max: number) => z.string().max(max);
export const id = z.string().regex(/^[A-Za-z0-9_-]{4,40}$/);
export const alt = text(200);
/** An uploaded image (a ready, public file of the ministry) wins over `imageUrl`; both are optional. */
export const picture = { fileId: z.uuid().optional(), decorative: z.boolean().optional() };
export const align = z.enum(["left", "center"]);
export const base = { id };

/** The pictures that come with Harvest (public/email), used until the ministry puts its own in their place. */
export const artIds = ["fields", "growth", "seedling", "wheat", "dunes", "hills", "verse", "verse-green", "verse-warm", "night", "dawn", "story", "thumb-growth", "thumb-hills", "thumb-seedling", "thumb-fields"] as const;
export type ArtId = (typeof artIds)[number];
export const art = z.enum(artIds).optional();

/** The colour behind a person's initials; without one it is a wash of the ministry's colour. */
export const avatarColors = ["blue", "green", "clay"] as const;
export type AvatarColor = (typeof avatarColors)[number];
export const rowFronts = ["date", "icon", "picture", "none"] as const;
export const rowIcons = ["check", "pin", "person", "people", "heart", "book", "bowl", "box", "home", "clock", "car", "calendar"] as const;
export type RowIcon = (typeof rowIcons)[number];
export const rowColors = ["teal", "blue", "green", "orange", "violet", "red", "grey"] as const;
export type RowColor = (typeof rowColors)[number];
/** One row of a list: a date, an icon with its colour, a picture or nothing in front; a title, a second line and a link. Every part may be left out. */
/** The calendar day the date words were written from, kept so the picker shows it again. Only the words are sent. */
export const pickedDate = z.iso.date().optional();
export const row = z.object({
  front: z.enum(rowFronts), date: pickedDate, day: text(20).optional(), icon: z.enum(rowIcons).optional(), color: z.enum(rowColors).optional(),
  imageUrl: optionalUrl.optional(), ...picture, alt: alt.optional(), art,
  title: text(200), detail: text(200).optional(), url: optionalUrl.optional(),
}).strict();
export type Row = z.infer<typeof row>;

export type Picture = { imageUrl?: string; fileId?: string; alt: string; decorative?: boolean };
/** A row's own picture. Beside a title it only repeats it, so it needs no description of its own. */
export const rowPictures = (items: readonly Row[]): Picture[] => items.filter(item => item.front === "picture").map(item => ({ imageUrl: item.imageUrl, fileId: item.fileId, alt: item.alt ?? "", decorative: true }));

/** A picked day in the words an email says it with, in English like the rest of what the app writes into one. */
export function dateWords(date: string) {
  const at = new Date(`${date}T00:00:00Z`), part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(at);
  return { day: part({ day: "numeric" }), month: part({ month: "long" }), weekday: part({ weekday: "long" }), shortWeekday: part({ weekday: "short" }) };
}
