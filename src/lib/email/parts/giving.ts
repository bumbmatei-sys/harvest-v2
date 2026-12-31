import { z } from "zod";
import { emailColors as K } from "../email-theme-registry";
import { base, optionalUrl, text } from "../schema";
import { definePart, empty } from "./define";

/**
 * The number in a typed amount ("$1,500", "1.500 €", "1.500.000", "1 500,50"). With both a point and a comma the later one is the decimal sign; one that stands
 * more than once, or before exactly three last digits, groups thousands. An amount is money, which has no three decimals.
 */
export function amount(value: string) {
  const typed = /\d(?:[\d.,'’]|\s(?=\d{3}(?!\d)))*/.exec(value)?.[0].replace(/['’\s]/g, "").replace(/[.,]+$/, "") ?? "";
  const at = Math.max(typed.lastIndexOf("."), typed.lastIndexOf(",")), sign = typed[at];
  const both = typed.includes(".") && typed.includes(",");
  const decimal = at > 0 && typed.indexOf(sign!) === at && (both || typed.length - at - 1 !== 3 || /^0+[.,]/.test(typed));
  const whole = (decimal ? typed.slice(0, at) : typed).replace(/[.,]/g, "");
  return Number(decimal ? `${whole}.${typed.slice(at + 1)}` : whole) || 0;
}
/** A giving goal: the bar, the amounts as they stand on the day of sending, and one button. Without a goal it is a plain appeal with a button. */
export const giving = definePart(z.object({ ...base, type: z.literal("giving"), heading: text(160), text: text(500), buttonLabel: text(60), buttonUrl: optionalUrl, noButton: z.boolean().optional(), raised: text(20).optional(), goal: text(20).optional() }).strict())({
  type: "giving",
  create: (id, c) => ({ id, type: "giving", heading: c("heading"), text: c("text"), buttonLabel: c("button"), buttonUrl: "" }),
  fields: [["heading", "text"], ["text", "area"], ["raised", "text"], ["goal", "text"], ["buttonLabel", "text"], ["buttonUrl", "url"]],
  summary: (block) => block.heading,
  links: (block) => block.noButton ? [] : [{ label: block.buttonLabel, url: block.buttonUrl }],
  render(block, kit) {
    const btn = block.noButton ? empty : kit.button(block.buttonLabel, block.buttonUrl, "buttonLabel", "left"), goal = amount(block.goal ?? "");
    if (!block.heading.trim() && !block.text.trim() && !btn.html && !goal) return empty;
    const share = goal ? Math.max(0, Math.min(100, Math.round((amount(block.raised ?? "") / goal) * 100))) : 0;
    const day = kit.sentDay;
    const cell = (classes: string, colour: string, radius: string, width = "") => `<td class="${classes}"${width ? ` width="${width}"` : ""} height="9" bgcolor="${colour}" style="height:9px;font-size:0;line-height:0;background:${colour};border-radius:${radius}">&nbsp;</td>`;
    // A goal with no amount typed yet draws no bar.
    const bar = goal ? `<div style="margin:16px 0 10px">${kit.table(`<tr>${share ? cell("em-fill", kit.bar, "9px", `${share}%`) : ""}${share < 100 ? cell("em-track", K.line, share ? "0 9px 9px 0" : "9px") : ""}</tr>`)}</div>` : "";
    const amounts = goal ? `<p class="em-muted" style="${kit.line(16, 24, 400, kit.muted, "margin-bottom:18px")}"><strong class="em-ink" style="color:${kit.ink}">${kit.esc(block.raised ?? "")}</strong> of ${kit.esc(block.goal ?? "")} on ${day}</p>` : "";
    const heading = block.heading.trim() ? `<h3 class="em-ink"${kit.edit("heading")} style="${kit.line(21, 27, 700, kit.ink, "letter-spacing:-0.025em")}">${kit.esc(block.heading)}</h3>` : "";
    return { html: kit.card(`<div class="em-in" style="padding:32px 34px 34px">${heading}${kit.p(block.text, kit.line(17, 26, 400, kit.muted, "margin-top:10px;margin-bottom:6px"), "em-muted", "text")}${bar}${amounts}${btn.html ? `<div style="padding-top:${goal ? 0 : 16}px">${btn.html}</div>` : ""}</div>`),
      text: [kit.merge(block.heading), kit.merge(block.text), goal ? `${kit.merge(block.raised ?? "")} of ${kit.merge(block.goal ?? "")} on ${day}` : "", btn.text].filter(Boolean).join("\n") };
  },
});
