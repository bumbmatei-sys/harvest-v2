import { message } from "../i18n/messages";
import type { Locale } from "../i18n/locale";
import { renderSystemEmail, type SystemEmail } from "../lib/email/system";
import { siteAddresses } from "../lib/site-address";
import { supportEmail } from "../lib/support";
import { emailChangeCodeMinutes, otpPolicy } from "./auth-otp-hash";

/** A system email: the plain text always, and the drawn version when it can be made. */
export type SystemMail = { subject: string; text: string; html?: string };

type Words = Omit<SystemEmail, "lang" | "brand" | "picture" | "mark" | "footer">;
type Key = Parameters<typeof message>[0];
const words_ = (path: string, locale: Locale) => (key: string, values?: Record<string, string | number>) => message(`SystemEmail.${path}${key}` as Key, values, locale);
type Picture = "signin" | "newmail" | "changed" | "invite";

/** The site as written under every mail, and where the pictures are served. Either may be unknown: the mail still goes. */
function addresses() {
  try {
    const { app, marketing } = siteAddresses();
    return { site: new URL(marketing).host, assets: app.startsWith("https:") ? app : null };
  } catch { return { site: "", assets: null }; }
}

/** A sign-in must never fail because of the design: whatever goes wrong while drawing, the plain text is what is sent. */
function compose(subject: string, picture: Picture, words: Words, locale: Locale): SystemMail {
  const t = words_("", locale);
  const brand = t("brand"), { site, assets } = addresses(), footer = site ? t("footer", { site }) : brand;
  const text = [words.title, words.lead,
    words.code && `${words.code.value}\n${words.code.note}`,
    words.who && `${words.who.name}\n${words.who.role}`,
    words.button && `${words.button.label}: ${words.button.url}`,
    words.small, words.note && (words.help ? `${words.note} ${words.help}` : words.note), footer].filter(Boolean).join("\n\n");
  try {
    const at = (name: string) => assets ? new URL(`/email/${name}`, assets).href : null;
    return { subject, text, html: renderSystemEmail({ ...words, lang: locale, brand, footer, picture: at(`system-${picture}.jpg`), mark: at("harvest-mark.png") }) };
  } catch {
    console.error("system_email_design_failed", { picture });
    return { subject, text };
  }
}

const minutes = otpPolicy.expiresIn / 60;

export function signInMail(code: string, locale: Locale): SystemMail {
  const t = words_("signIn.", locale);
  return compose(message("Email.signInSubject", undefined, locale), "signin",
    { title: t("title"), lead: t("lead"), code: { value: code, note: message("SystemEmail.worksFor", { minutes }, locale) }, small: t("never"), note: t("ignore") }, locale);
}

export function newEmailMail(code: string, locale: Locale): SystemMail {
  const t = words_("newEmail.", locale);
  return compose(message("Email.changeEmailSubject", undefined, locale), "newmail",
    { title: t("title"), lead: t("lead"), code: { value: code, note: message("SystemEmail.worksFor", { minutes: emailChangeCodeMinutes }, locale) }, note: t("ignore") }, locale);
}

/** To the address the account had: the help address, and no link to sign in. */
export function emailChangedMail(locale: Locale): SystemMail {
  const t = words_("changed.", locale);
  const help = supportEmail();
  return compose(message("Email.changedSubject", undefined, locale), "changed",
    { title: t("title"), lead: t("lead"), note: t(help ? "notYou" : "notYouNoAddress"), help }, locale);
}

export function teamInvitationMail(invitation: { ministry: string; inviter: string; role: string; url: string; days: number }, locale: Locale): SystemMail {
  const t = words_("invite.", locale);
  const { ministry, inviter, url, days } = invitation, role = words_("invite.roles.", locale)(invitation.role);
  const initials = ministry.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
  return compose(t("subject", { ministry }), "invite",
    { title: t("title", { ministry }), lead: t("lead", { inviter: inviter.trim() || t("someone") }), who: { initials, name: ministry, role: t("joinAs", { role }) },
      button: { label: t("accept"), url }, note: t("works", { days }) }, locale);
}
