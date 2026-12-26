/**
 * The emails Harvest sends itself, as the founder drew them (docs/design/reference/system-emails): the logo, one picture card with the words, a note
 * under it and the site. Built from the same shell as the newsletter email. No tracking, and no link except the button and the help address.
 */
import { emailColors as K } from "./email-theme-registry";
import { fontStacks } from "./blocks";
import { emailButton, emailCard, emailRow, emailTable, escapeHtml } from "./shell";

export type SystemEmail = {
  lang: string; brand: string; title: string; lead: string;
  /** Public addresses of pictures that come with Harvest; left out where this app has no https address. */
  picture: string | null; mark: string | null;
  /** The code as one piece of real text, and how long it works. */
  code?: { value: string; note: string };
  who?: { initials: string; name: string; role: string };
  button?: { label: string; url: string };
  /** Inside the card, under everything. */ small?: string;
  /** Under the card. `help` is written after the note and opens a new message. */ note?: string; help?: string | null;
  footer: string;
};

export function renderSystemEmail(mail: SystemEmail) {
  const font = fontStacks.helvetica, esc = escapeHtml;
  const line = (size: number, height: number, weight: number, colour: string, extra = "") => `margin:0;overflow-wrap:anywhere;text-wrap:balance;font-family:${font};font-size:${size}px;line-height:${height}px;font-weight:${weight};color:${colour};${extra}`;
  const p = (words: string, style: string, classes: string) => `<p class="${classes}" style="${style}">${esc(words)}</p>`;
  const panel = (inner: string, margin: string) => emailTable(`<tr><td class="em-panel" bgcolor="${K.defaultCanvas}" style="background:${K.defaultCanvas};border-radius:20px">${inner}</td></tr>`, "", `margin:${margin}`);
  const code = mail.code ? panel(`<div style="padding:22px 8px 20px;text-align:center">${p(mail.code.value, line(46, 50, 700, K.ink, "letter-spacing:.13em;padding-left:.13em;font-variant-numeric:tabular-nums"), "em-ink")}${p(mail.code.note, line(14.5, 20, 400, K.muted, "margin-top:9px"), "em-muted")}</div>`, "20px 0 14px") : "";
  const who = mail.who ? panel(emailTable(`<tr><td width="59" valign="middle" style="padding:14px 0 14px 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="46" height="46" bgcolor="${K.verse}" style="width:46px;height:46px;border-radius:23px;background:${K.verse};color:${K.white};font-family:${font};font-size:15px;font-weight:700">${esc(mail.who.initials)}</td></tr></table></td><td valign="middle" style="padding:14px 16px 14px 0;text-align:left">${p(mail.who.name, line(16.5, 21, 600, K.ink), "em-ink")}${p(mail.who.role, line(14.5, 20, 400, K.muted), "em-muted")}</td></tr>`), "20px 0") : "";
  const button = mail.button ? emailButton({ url: mail.button.url, label: mail.button.label, solid: true, fill: K.defaultPrimary, textColor: K.white, radius: 999, font }) : "";
  const picture = mail.picture ? `<img src="${esc(mail.picture)}" alt="" width="600" style="display:block;width:100%;max-width:100%;height:auto;border:0;border-radius:22px 22px 0 0">` : "";
  const inside = `${picture}<div class="em-in" style="padding:30px 34px 34px;text-align:center"><h1 class="em-ink em-h1" style="${line(34, 39, 700, K.ink, "letter-spacing:-.03em;margin-bottom:8px")}">${esc(mail.title)}</h1>`
    + `${p(mail.lead, line(17, 26, 400, K.muted), "em-muted")}${code}${who}${button}${mail.small ? p(mail.small, line(14.5, 22, 400, K.muted, "margin-top:4px"), "em-muted") : ""}</div>`;
  const help = mail.help ? ` <a href="mailto:${esc(mail.help)}" class="em-brand" style="color:${K.templateBlueText};font-weight:600;text-decoration:none">${esc(mail.help)}</a>` : "";
  const logo = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>${mail.mark ? `<td style="padding-right:9px"><img src="${esc(mail.mark)}" alt="" width="30" height="30" style="display:block;border:0"></td>` : ""}<td>${p(mail.brand, line(18, 30, 700, K.ink), "em-ink")}</td></tr></table>`;
  const rows = emailRow(`<div style="padding:6px 0 20px">${logo}</div>`) + emailCard(inside)
    + (mail.note ? emailRow(`<p class="em-muted" style="${line(14.5, 22, 400, K.muted, "padding:4px 14px 0;text-align:center")}">${esc(mail.note)}${help}</p>`) : "")
    + emailRow(`<p class="em-muted" style="${line(14, 22, 400, K.muted, "padding:22px 0 10px;text-align:center")}">${esc(mail.footer)}</p>`);
  const css = `@media only screen and (max-width:620px){.em-wrap{width:100%!important}.em-in{padding:24px 22px 26px!important}.em-h1{font-size:33px!important;line-height:36px!important}.em-btn{width:100%!important}}`
    + `@media (prefers-color-scheme:dark){.em-bg{background:${K.darkCanvas}!important}.em-card{background:${K.darkCard}!important;box-shadow:none!important}.em-panel{background:${K.darkPanel}!important}.em-ink{color:${K.darkInk}!important}.em-muted{color:${K.darkMuted}!important}}`;
  return `<!doctype html><html lang="${esc(mail.lang)}" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(mail.title)}</title><style>${css}</style></head>`
    + `<body class="em-bg" style="margin:0;padding:0;background:${K.defaultCanvas}">${emailTable(`<tr><td align="center" style="padding:20px 16px 10px"><table role="presentation" class="em-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;text-align:left">${rows}</table></td></tr>`, ` class="em-bg" bgcolor="${K.defaultCanvas}"`, `background:${K.defaultCanvas}`)}</body></html>`;
}
