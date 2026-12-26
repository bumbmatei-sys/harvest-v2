/** The pieces every Harvest email is drawn with, shared by the newsletter renderer and the emails Harvest sends itself: tables, inline styles, an Outlook-safe button. */
import { emailColors as K } from "./email-theme-registry";

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const emailTable = (rows: string, attrs = "", style = "") => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${attrs} style="border-collapse:separate;${style}">${rows}</table>`;
export const emailRow = (inner: string) => `<tr><td>${inner}</td></tr>`;
/** A white card with 22px corners and one soft shadow (square and flat in old Outlook). */
export const emailCard = (inner: string, margin = "0 0 14px") => emailRow(emailTable(`<tr><td class="em-card" bgcolor="${K.white}" style="background:${K.white};border-radius:22px;box-shadow:${K.shadow};overflow:hidden">${inner}</td></tr>`, "", `margin:${margin}`));

/** A VML round rectangle for Outlook, a padded anchor everywhere else. `url` is a validated link and `label` plain words. */
export function emailButton({ url, label, align = "center", solid, fill, textColor, radius, font, attrs = "" }: {
  url: string; label: string; align?: "center" | "left"; solid: boolean; fill: string; textColor: string; radius: number; font: string; /** Extra attributes on the link, such as the editor's mark of the field it shows. */ attrs?: string;
}) {
  const arc = Math.min(50, Math.round(radius / 0.44));
  return `<table role="presentation" class="em-btn" cellpadding="0" cellspacing="0" border="0"${align === "center" ? ' align="center"' : ""} width="260" style="width:260px;margin:${align === "center" ? "0 auto" : "0"}"><tr><td align="center"${solid ? ` bgcolor="${fill}"` : ""} class="${solid ? "em-button" : "em-line"}" style="border-radius:${radius}px;border:2px solid ${fill};background:${solid ? fill : "transparent"}">`
    + `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(url)}" style="height:54px;v-text-anchor:middle;width:260px" arcsize="${arc}%" strokecolor="${fill}" ${solid ? `fillcolor="${fill}"` : 'filled="f"'}><w:anchorlock/><center style="color:${textColor};font-family:${font};font-size:16px;font-weight:bold">${escapeHtml(label)}</center></v:roundrect><![endif]-->`
    + `<!--[if !mso]><!--><a href="${escapeHtml(url)}" target="_blank" class="${solid ? "em-onfill" : "em-brand"}"${attrs} style="display:block;padding:14px 24px;font-family:${font};font-size:17px;line-height:22px;font-weight:600;color:${textColor};text-decoration:none;border-radius:${radius}px">${escapeHtml(label)}</a><!--<![endif]-->`
    + `</td></tr></table>`;
}
