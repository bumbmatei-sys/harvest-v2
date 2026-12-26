import { appendFile } from "node:fs/promises";
import { message } from "../i18n/messages";
import type { Locale } from "../i18n/locale";
import { renderSystemEmail, type SystemEmail } from "../lib/email/system";
import { runtimeEnv } from "../lib/env";
import { appOrigin } from "../lib/site-address";
import { emailSender, mailConfigFromEnvironment } from "./email";
import { otpPolicy } from "./auth-otp-hash";
import type { SystemMail } from "./system-email";

/**
 * The four booking emails as drawn (docs/design/reference/booking). Service mails from a ministry: who calls them, when, and never twice or for a
 * cancelled meeting, is the booking server's job. Real delivery is a constant off switch.
 */
export const BOOKING_EMAIL_LIVE_DELIVERY: boolean = false;

export type BookingPlace = { kind: "in_person"; name: string; address?: string | null; /** How to find it, in words. */ directions?: string | null; directionsUrl?: string | null }
  | { kind: "phone"; phone?: string | null }
  | { kind: "video"; /** The page on Harvest that names the site before going there; the meeting link itself is never in a mail. */ joinPageUrl: string; site?: string | null };
export type BookingFacts = {
  ministry: string; ministryAddress?: string | null; member: string; visitor: string;
  /** The kind of meeting, in the ministry's words. */ meeting: string;
  startsAt: Date; endsAt: Date; visitorTimeZone: string; memberTimeZone: string; place: BookingPlace;
  /** The signed link of this booking; opening it changes nothing. */ manageUrl: string; calendarUrl?: string | null;
  /** Who reads it: the person who booked (the default) or the team member, who gets the same reminders in their own zone. */ reader?: "visitor" | "member";
  /** The booking in Harvest: the only link in the team member's mails. */ openUrl?: string;
  /** Which reminders this meeting sends; both unless said. */ reminders?: { dayBefore: boolean; hourBefore: boolean };
};
export type BookingTeamFacts = BookingFacts & { visitorEmail: string; newInPeople?: boolean; note?: string | null; openUrl: string };

type Key = Parameters<typeof message>[0];
const words = (locale: Locale) => (key: string, values?: Record<string, string | number>) => message(`BookingEmail.${key}` as Key, values, locale);
const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();

/** Days and times as the reader's own zone has them, the zone named beside the meeting. */
function moment(facts: Pick<BookingFacts, "startsAt" | "endsAt">, zone: string, locale: Locale) {
  const format = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(date);
  const time = (date: Date) => format(date, { hour: "numeric", minute: "2-digit" });
  // "10:00 to 10:30 AM": the half of the day is written once when both ends share it.
  const half = (date: Date) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone }).formatToParts(date).find((part) => part.type === "dayPeriod")?.value;
  const from = half(facts.startsAt) && half(facts.startsAt) === half(facts.endsAt) ? time(facts.startsAt).replace(half(facts.startsAt)!, "").trim() : time(facts.startsAt);
  const zoneName = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "long" }).formatToParts(facts.startsAt).find((part) => part.type === "timeZoneName")?.value ?? zone;
  return { day: format(facts.startsAt, { weekday: "long" }), month: format(facts.startsAt, { month: "short" }), date: format(facts.startsAt, { day: "numeric" }),
    time: time(facts.startsAt), from, until: time(facts.endsAt), zone: zoneName };
}

/** Links may come as paths on this app. */
const absolute = (value: string) => value.startsWith("/") ? new URL(value, appOrigin()).href : value;

function placeRow(facts: BookingFacts, locale: Locale) {
  const t = words(locale), place = facts.place;
  if (place.kind === "in_person") return { title: place.name, detail: [place.address, place.directions].filter((words) => words?.trim()).join("\n") || undefined };
  if (place.kind === "video") return { title: t("videoPlace") };
  const title = facts.reader === "member" ? t("youCall", { name: first(facts.visitor) }) : t("byPhone", { member: first(facts.member) });
  return { title, detail: place.phone ?? undefined };
}

type Words = Omit<SystemEmail, "lang" | "brand" | "picture" | "mark" | "footer" | "sender">;
function compose(subject: string, picture: "signin" | "newmail" | "changed" | "invite", facts: Pick<BookingFacts, "ministry" | "ministryAddress">, given: Words, locale: Locale): SystemMail {
  const content = { ...given, ...(given.button && { button: { ...given.button, url: absolute(given.button.url) } }), ...(given.link && { link: { ...given.link, url: absolute(given.link.url) } }) };
  const t = words(locale), footer = facts.ministryAddress?.trim() ? t("footerAt", { ministry: facts.ministry, address: facts.ministryAddress.trim() }) : t("footer", { ministry: facts.ministry });
  const text = [content.title, content.lead,
    content.code && `${content.code.value}\n${content.code.note}`,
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

const zoneOf = (facts: BookingFacts) => facts.reader === "member" ? facts.memberTimeZone : facts.visitorTimeZone;
/** Who the meeting is with, as the reader would say it. */
const withName = (facts: BookingFacts) => facts.reader === "member" ? facts.visitor : facts.member;

/** The date row and the place, for a reminder or a change. */
function meetingFacts(facts: BookingFacts, locale: Locale) {
  const t = words(locale), at = moment(facts, zoneOf(facts), locale);
  return { at, rows: [{ day: { month: at.month, day: at.date }, title: t("when", { day: at.day, from: at.from, until: at.until }), detail: `${t("withMember", { meeting: facts.meeting, member: withName(facts) })}\n${at.zone}` },
    placeRow(facts, locale)] };
}
/** The team member's own reminders carry no visitor links. */
const manageLink = (facts: BookingFacts, locale: Locale) => facts.reader === "member" ? undefined : { label: words(locale)("move"), url: facts.manageUrl };
const because = (facts: BookingFacts, locale: Locale) => facts.reader === "member" ? undefined : words(locale)("because", { ministry: facts.ministry });
const directions = (facts: BookingFacts, locale: Locale) => {
  const t = words(locale), place = facts.place;
  // The team member's button never uses the visitor's own links: it opens the booking in Harvest.
  if (facts.reader === "member") return facts.openUrl ? { label: t("open"), url: facts.openUrl } : undefined;
  if (place.kind === "video") return { label: t("join"), url: place.joinPageUrl };
  return place.kind === "in_person" && place.directionsUrl ? { label: t("directions"), url: place.directionsUrl } : undefined;
};

/** Only the reminders that will really come: the meeting's own settings, and none whose moment has passed. */
function reminderLine(facts: BookingFacts, locale: Locale) {
  const t = words(locale), ahead = facts.startsAt.getTime() - Date.now(), set = facts.reminders ?? { dayBefore: true, hourBefore: true };
  const day = set.dayBefore && ahead > 86_400_000, hour = set.hourBefore && ahead > 3_600_000;
  return day && hour ? t("booked.note") : day ? t("booked.noteDay") : hour ? t("booked.noteHour") : undefined;
}

export function bookedMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { rows } = meetingFacts(facts, locale);
  return compose(t("booked.subject", { ministry: facts.ministry }), "newmail", facts, {
    title: t("booked.title", { name: first(facts.visitor) }), lead: t("booked.lead", { member: first(facts.member) }), facts: rows,
    ...(facts.calendarUrl && { button: { label: t("calendar"), url: facts.calendarUrl } }), link: manageLink(facts, locale), note: reminderLine(facts, locale) }, locale);
}

/** The day before. */
export function soonMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { at, rows } = meetingFacts(facts, locale);
  return compose(t("soon.subject", { time: at.time }), "signin", facts, {
    title: t("soon.title"), lead: t("soon.lead", { member: first(withName(facts)), day: at.day, time: at.time }), facts: rows,
    button: directions(facts, locale), link: manageLink(facts, locale), note: because(facts, locale) }, locale);
}

/** One hour before. A video meeting has the button to the page that leads to the call. */
export function videoMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { rows } = meetingFacts(facts, locale), place = facts.place;
  return compose(t("video.subject"), "changed", facts, {
    title: t("video.title"), lead: t("video.lead", { member: withName(facts) }), facts: place.kind === "video" ? rows.slice(0, 1) : rows,
    button: directions(facts, locale), link: manageLink(facts, locale), note: facts.reader !== "member" && place.kind === "video" && place.site ? t("video.note", { site: place.site }) : because(facts, locale) }, locale);
}

/** The new time, after the person or the team moved it. */
export function movedMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { at, rows } = meetingFacts(facts, locale);
  return compose(t("moved.subject"), "newmail", facts, {
    title: t("moved.title"), lead: t("moved.lead", { member: first(withName(facts)), day: at.day, time: at.time }), facts: rows,
    ...(facts.reader === "member" ? { button: directions(facts, locale) } : facts.calendarUrl && { button: { label: t("calendar"), url: facts.calendarUrl } }), link: manageLink(facts, locale), note: because(facts, locale) }, locale);
}

/** Only the member changed: the time stays, the person hears whom they now meet. */
export function newMemberMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { at, rows } = meetingFacts(facts, locale);
  return compose(t("newMember.subject", { member: first(facts.member) }), "newmail", facts, {
    title: t("newMember.subject", { member: first(facts.member) }), lead: t("newMember.lead", { member: first(facts.member), day: at.day, time: at.time }), facts: rows,
    ...(facts.calendarUrl && { button: { label: t("calendar"), url: facts.calendarUrl } }), link: manageLink(facts, locale), note: because(facts, locale) }, locale);
}

/** A cancelled meeting: what will not happen, and no link, since the booking's own stops with it. */
export function cancelledMail(facts: BookingFacts, locale: Locale): SystemMail {
  const t = words(locale), { at, rows } = meetingFacts(facts, locale);
  return compose(t("cancelled.subject"), "changed", facts, {
    title: t("cancelled.title"), lead: t("cancelled.lead", { member: first(withName(facts)), day: at.day, time: at.time }), facts: rows.slice(0, 1), note: because(facts, locale) }, locale);
}

export type BookingCodeFacts = { code: string; ministry: string; /** The meeting the code is for. */ meeting?: { kind: string; startsAt: Date; endsAt: Date; timeZone: string } };

/** The code that confirms a visitor's address, in the look of the sign-in code mail. The code is in no subject, link or picture. */
export function codeMail({ code, ministry, meeting }: BookingCodeFacts, locale: Locale): SystemMail {
  const t = words(locale);
  const at = meeting && moment(meeting, meeting.timeZone, locale);
  return compose(t("code.subject", { ministry }), "signin", { ministry }, {
    title: t("code.title"), lead: t("code.lead", { ministry }), code: { value: code, note: message("SystemEmail.worksFor", { minutes: otpPolicy.expiresIn / 60 }, locale) },
    ...(meeting && at && { facts: [{ day: { month: at.month, day: at.date }, title: t("when", { day: at.day, from: at.from, until: at.until }), detail: `${meeting.kind}\n${at.zone}` }] }),
    note: t("code.ignore") }, locale);
}

/** To the team member who is met. Their own note stays out of the subject. */
export function teamMail(facts: BookingTeamFacts, locale: Locale): SystemMail {
  const t = words(locale), at = moment(facts, facts.memberTimeZone, locale), place = facts.place;
  const where = place.kind === "in_person" ? t("at", { place: place.name }) : place.kind === "video" ? t("videoPlace") : [facts.visitor, place.phone].filter(Boolean).join(" · ");
  const minutes = Math.round((facts.endsAt.getTime() - facts.startsAt.getTime()) / 60_000);
  return compose(t("admin.subject", { name: facts.visitor }), "invite", facts, {
    title: t("admin.title", { name: facts.visitor }), lead: t("admin.lead", { meeting: facts.meeting, minutes }),
    facts: [{ day: { month: at.month, day: at.date }, title: t("when", { day: at.day, from: at.from, until: at.until }), detail: `${where}\n${at.zone}` },
      { title: facts.visitorEmail, detail: facts.newInPeople === undefined ? undefined : t(facts.newInPeople ? "admin.new" : "admin.known") }],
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
  if (!mailbox || runtimeEnv().NODE_ENV === "production") return { sent: false };
  // Written to the test mailbox counts as done, or the same mail would be claimed again and again.
  await appendFile(`${mailbox}.booking`, `${JSON.stringify({ to, ...mail })}\n`, { mode: 0o600 });
  return { sent: true };
}

/** The sender the booking server's code mail takes. While delivery is off the code goes to the test mailbox file only, outside production. */
export async function deliverBookingCode(mail: BookingCodeFacts & { to: string }, locale: Locale = "en"): Promise<void> {
  const { to, ...facts } = mail, content = codeMail(facts, locale);
  if (BOOKING_EMAIL_LIVE_DELIVERY) return emailSender(mailConfigFromEnvironment()).send({ to, ...content });
  const mailbox = process.env.HARVEST_E2E_MAILBOX;
  if (mailbox && runtimeEnv().NODE_ENV !== "production") await appendFile(`${mailbox}.booking-codes`, `${JSON.stringify({ to, code: facts.code, ministry: facts.ministry, ...content })}\n`, { mode: 0o600 });
}
