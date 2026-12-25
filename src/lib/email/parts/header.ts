import { z } from "zod";
import { deep, onColor, seen } from "../colour";
import { align, base, text } from "../schema";
import { emailColors as K } from "../email-theme-registry";
import { definePart } from "./define";

/** The ministry's round mark, its name and the day the email goes out. */
export const header = definePart(z.object({ ...base, type: z.literal("header"), title: text(120), showLogo: z.boolean(), align }).strict())({
  type: "header",
  create: (id, c) => ({ id, type: "header", title: c("title"), showLogo: true, align: "left" }),
  fields: [["title", "text"], ["showLogo", "switch"], ["align", { select: ["left", "center"] }]],
  summary: (block) => block.title,
  render(block, kit) {
    const logo = block.showLogo ? kit.logo : null;
    const title = kit.merge(block.title).trim() || kit.merge("{{ministryName}}");
    const initials = kit.initials(title);
    const mark = logo ? `<img src="${kit.esc(logo)}" alt="" height="36" style="display:block;height:36px;width:auto;border:0;border-radius:10px">`
      : block.showLogo && initials ? kit.circle(36, seen(deep(kit.primary), K.defaultCanvas), onColor(seen(deep(kit.primary), K.defaultCanvas)), initials, "em-mark") : "";
    const day = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(kit.sentOn);
    // Beside its logo or initials the name is in ink, as drawn; without a mark it carries the ministry's colour itself.
    const name = `<span class="${mark ? "em-ink" : "em-brand"}"${kit.edit("title")} style="font-family:${kit.font};font-size:16px;font-weight:600;letter-spacing:-0.01em;color:${mark ? kit.bgInk : kit.bgColorText};overflow-wrap:anywhere">${kit.esc(title)}</span>`;
    const cells = block.align === "center"
      ? `<td align="center" style="padding:8px 4px 16px">${mark ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">${mark}</td></tr></table>` : ""}<div style="padding-top:8px">${name}</div></td>`
      : `${mark ? `<td width="47" valign="middle" style="padding:8px 0 16px 4px">${mark}</td>` : ""}<td valign="middle" style="padding:8px 0 16px 0">${name}</td><td valign="middle" align="right" style="padding:8px 4px 16px"><span class="em-muted" style="font-family:${kit.font};font-size:14px;color:${kit.bgMuted};white-space:nowrap">${day}</span></td>`;
    return { html: kit.fullRow(kit.table(`<tr>${cells}</tr>`)), text: title.toUpperCase() };
  },
});
