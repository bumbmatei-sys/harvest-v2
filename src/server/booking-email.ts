import { appendFile } from "node:fs/promises";
import { message } from "../i18n/messages";
import type { Locale } from "../i18n/locale";
import { renderSystemEmail, type SystemEmail } from "../lib/email/system";
import { runtimeEnv } from "../lib/env";
import { appOrigin } from "../lib/site-address";
import { emailSender, mailConfigFromEnvironment } from "./email";
import type { SystemMail } from "./system-email";

/**
 * The four booking emails as drawn (docs/design/reference/booking). Service mails from a ministry: who calls them, when, and never twice or for a
 * cancelled meeting, is the booking server's job. Real delivery is a constant off switch.
 */
export const BOOKING_EMAIL_LIVE_DELIVERY: boolean = false;

export type BookingPlace = { kind: "in_person"; name: string; address?: string | null; directionsUrl?: string | null }
  | { kind: "phone"; phone?: string | null }
  | { kind: "video"; /** The page on Harvest that names the site before going there; the meeting link itself is never in a mail. */ joinPageUrl: string; site: string };
export type BookingFacts = {
  ministry: string; ministryAddress?: string | null; member: string; visitor: string;
  /** The kind of meeting, in the ministry's words. */ meeting: string;
  startsAt: Date; endsAt: Date; visitorTimeZone: string; memberTimeZone: string; place: BookingPlace;
  /** The signed link of this booking; opening it changes nothing. */ manageUrl: string; calendarUrl?: string | null;
};
export type BookingTeamFacts = BookingFacts & { visitorEmail: string; newInPeople: boolean; note?: string | null; openUrl: string };

type Key = Parameters<typeof message>[0];
const words = (locale: Locale) => (key: string, values?: Record<string, string | number>) => message(`BookingEmail.${key}` as Key, values, locale);
const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();

/** Days and times as the reader's own zone has them, the zone named beside the meeting. */
function moment(facts: BookingFacts, zone: string, locale: Locale) {
  const format = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(date);
  const time = (date: Date) => format(date, { hour: "numeric", minute: "2-digit" });
  // "10:00 to 10:30 AM": the half of the day is written once when both ends share it.
  const half = (date: Date) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone }).formatToParts(date).find((part) => part.type === "dayPeriod")?.value;
  const from = half(facts.startsAt) && half(facts.startsAt) === half(facts.endsAt) ? time(facts.startsAt).replace(half(facts.startsAt)!, "").trim() : time(facts.startsAt);
  const zoneName = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "long" }).formatToParts(facts.startsAt).find((part) => part.type === "timeZoneName")?.value ?? zone;
  return { day: format(facts.startsAt, { weekday: "long" }), month: format(facts.startsAt, { month: "short" }), date: format(facts.startsAt, { day: "numeric" }),
    time: time(facts.startsAt), from, until: time(facts.endsAt), zone: zoneName };
}

function placeRow(facts: BookingFacts, locale: Locale) {
  const t = words(locale), place = facts.place;
  if (place.kind === "in_person") return { title: place.name, detail: place.address ?? undefined };
  if (place.kind === "video") return { title: t("videoPlace") };
  return { title: t("byPhone", { member: first(facts.member) }), detail: place.phone ?? undefined };
}

type Words = Omit<SystemEmail, "lang" | "brand" | "picture" | "mark" | "footer" | "sender">;
function compose(subject: string, picture: "signin" | "newmail" | "changed" | "invite", facts: BookingFacts, content: Words, locale: Locale): SystemMail {
  const t = words(locale), footer = facts.ministryAddress?.trim() ? t("footerAt", { ministry: facts.ministry, address: facts.ministryAddress.trim() }) : t("footer", { ministry: facts.ministry });
  const text = [content.title, content.lead,
    ...(content.facts ?? []).map((fact) => [fact.title, fact.detail].filter(Boolean).join("\n")),
    content.quote && `${content.quote.label}:\n${content.quote.words}`,
    content.button && `${content.button.label}: ${content.button.url}`,
    content.link && `${content.link.label}: ${content.link.url}`,
    content.note, footer].filter(Boolean).join("\n\n");
  try {
    const app = appOrigin(), image = app.startsWith("https:") ? new URL(`/email/system-${picture}.jpg`, app).href : null;
    return { subject, text, html: renderSystemEmail({ ...content, lang: locale, brand: facts.ministry, sender: { initials: initials(facts.ministry), name: facts.ministry }, picture: image, mark: null, footer }) };
  } catch {
    console.error("booking_email_design_failed", { picture });
    return { subject, text };
  }
}

/** The date row and the place, for the person who booked. */
function visitorFacts(facts: BookingFacts, locale: Locale) {
  const t = words(locale), at = moment(facts, facts.visitorTimeZone, locale);
  return { at, rows: [{ day: { month: at.month, day: at.date }, title: t("when", { day: at.day, from: at.from, until: at.until }), detail: `${t("withMember", { meeting: facts.meeting, member: facts.member })}\n${at.zone}` },
    placeRow(facts, locale)] };
}

export function bookedMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { rows } = visitorFacts(facts, locale);
  return compose(t("booked.subject", { ministry: facts.ministry }), "newmail", facts, {
    title: t("booked.title", { name: first(facts.visitor) }), lead: t("booked.lead", { member: first(facts.member) }), facts: rows,
    ...(facts.calendarUrl && { button: { label: t("calendar"), url: facts.calendarUrl } }), link: { label: t("move"), url: facts.manageUrl }, note: t("booked.note") }, locale);
}

/** The day before. */
export function soonMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { at, rows } = visitorFacts(facts, locale), place = facts.place;
  const button = place.kind === "in_person" && place.directionsUrl ? { label: t("directions"), url: place.directionsUrl } : place.kind === "video" ? { label: t("join"), url: place.joinPageUrl } : undefined;
  return compose(t("soon.subject", { time: at.time }), "signin", facts, {
    title: t("soon.title"), lead: t("soon.lead", { member: first(facts.member), day: at.day, time: at.time }), facts: rows,
    ...(button && { button }), link: { label: t("move"), url: facts.manageUrl }, note: t("because", { ministry: facts.ministry }) }, locale);
}

/** One hour before a video meeting. */
export function videoMail(facts: BookingFacts & { place: Extract<BookingPlace, { kind: "video" }> }, locale: Locale): SystemMail {
  const t = words(locale), { rows } = visitorFacts(facts, locale);
  return compose(t("video.subject"), "changed", facts, {
    title: t("video.title"), lead: t("video.lead", { member: facts.member }), facts: rows.slice(0, 1),
    button: { label: t("join"), url: facts.place.joinPageUrl }, link: { label: t("move"), url: facts.manageUrl }, note: t("video.note", { site: facts.place.site }) }, locale);
}

/** To the team member who is met. Their own note stays out of the subject. */
export function teamMail(facts: BookingTeamFacts, locale: Locale): SystemMail {
  const t = words(locale), at = moment(facts, facts.memberTimeZone, locale), place = facts.place;
  const where = place.kind === "in_person" ? t("at", { place: place.name }) : place.kind === "video" ? t("videoPlace") : [facts.visitor, place.phone].filter(Boolean).join(" · ");
  const minutes = Math.round((facts.endsAt.getTime() - facts.startsAt.getTime()) / 60_000);
  return compose(t("admin.subject", { name: facts.visitor }), "invite", facts, {
    title: t("admin.title", { name: facts.visitor }), lead: t("admin.lead", { meeting: facts.meeting, minutes }),
    facts: [{ day: { month: at.month, day: at.date }, title: t("when", { day: at.day, from: at.from, until: at.until }), detail: `${where}\n${at.zone}` },
      { title: facts.visitorEmail, detail: t(facts.newInPeople ? "admin.new" : "admin.known") }],
    ...(facts.note?.trim() && { quote: { label: t("admin.about"), words: facts.note.trim() } }),
    button: { label: t("open"), url: facts.openUrl }, note: t("admin.note") }, locale);
}

/**
 * Sends one booking mail. While delivery is off nothing is sent: outside production, with a test mailbox configured, it is written to a local file.
 * `idempotencyKey` names the booking and the mail, so the provider drops a repeat where it can.
 */
export async function deliverBookingMail(to: string, mail: SystemMail, options: { idempotencyKey: string }): Promise<{ sent: boolean }> {
  if (BOOKING_EMAIL_LIVE_DELIVERY) {
    await emailSender(mailConfigFromEnvironment()).send({ to, ...mail, idempotencyKey: options.idempotencyKey });
    return { sent: true };
  }
  const mailbox = process.env.HARVEST_E2E_MAILBOX;
  if (mailbox && runtimeEnv().NODE_ENV !== "production") await appendFile(`${mailbox}.booking`, `${JSON.stringify({ to, ...mail })}\n`, { mode: 0o600 });
  return { sent: false };
}
