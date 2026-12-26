/** How people and dates read in the mail screens. Pure: used by the screens and their tests. */
import { firstCharacter } from "../initials";
export type Person = { name: string; address: string };

/** `Name <a@b.c>` or a bare address, with the mailbox's own name for the sender when it gives one. */
export function parseSender(value: string, name?: string): Person {
  const match = /^\s*(.*?)\s*<([^<>\s]+)>\s*$/.exec(value);
  const address = (match ? match[2] : value.includes("@") ? value : "").trim();
  const given = (name ?? (match ? match[1] : value.includes("@") ? "" : value)).replace(/^"|"$/g, "").trim();
  return { name: given, address };
}

/** What to call someone: their name, else their address. */
export const displayName = (person: Person) => person.name || person.address;
export const firstName = (person: Person) => {
  if (person.name) return person.name.split(/\s+/)[0];
  const word = person.address.split("@")[0].split(/[._-]+/)[0] ?? "";
  return word ? word[0].toUpperCase() + word.slice(1) : person.address;
};
export const isSelf = (person: Person, self?: string) => !!self && person.address.toLowerCase() === self.toLowerCase();

export function initials(label: string) {
  const words = label.replace(/@.*$/, "").split(/[\s._-]+/).filter(Boolean);
  const first = firstCharacter(words[0] ?? "");
  return (first + (words.length > 1 ? firstCharacter(words.at(-1)!) : firstCharacter((words[0] ?? "").slice(first.length)))).toUpperCase() || "?";
}

export type Day = "today" | "yesterday" | "earlier";
export function dayOf(date: Date, now = new Date()): Day {
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : "earlier";
}

/** A time today, otherwise the day and month; the year only when it is not this one. */
type ShortDate = { hour?: "numeric"; minute?: "2-digit"; day?: "numeric"; month?: "short"; year?: "numeric" };
export function shortDate(date: Date, now = new Date()): ShortDate {
  if (dayOf(date, now) === "today") return { hour: "numeric", minute: "2-digit" };
  return { day: "numeric", month: "short", ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }) };
}

/** One of six colours, from the person's name; an address alone gives the same words ("ruth.okafor@…" and "Ruth Okafor"). */
export function mailTone(label: string) {
  const key = label.toLowerCase().replace(/@.*$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return 1 + ([...key].reduce((sum, char) => sum + char.codePointAt(0)!, 0) % 6);
}
