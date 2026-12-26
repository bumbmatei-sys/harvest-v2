import { z } from "zod";
import { base, optionalUrl, httpsUrl, text } from "../schema";
import { definePart, empty } from "./define";

/** Which round icon a link wears, from where it goes. */
export function networkOf(url: string): "web" | "instagram" | "youtube" | "facebook" {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return host === "instagram.com" ? "instagram" : host === "youtube.com" || host === "youtu.be" ? "youtube" : host === "facebook.com" || host === "fb.com" ? "facebook" : "web";
}
export const social = definePart(z.object({ ...base, type: z.literal("social"), links: z.array(z.object({ label: text(40), url: optionalUrl }).strict()).max(6) }).strict())({
  type: "social",
  create: (id, c) => ({ id, type: "social", links: [{ label: c("linkOne"), url: "" }, { label: c("linkTwo"), url: "" }] }),
  fields: [],
  summary: (block) => block.links.map((link) => link.label).join(", "),
  links: (block) => block.links,
  render(block, kit) {
    const links = block.links.flatMap(link => { const url = httpsUrl(link.url); return url && link.label.trim() ? [{ label: kit.merge(link.label), icon: networkOf(url), url: kit.link(url)! }] : []; });
    if (!links.length) return empty;
    const icon = (l: (typeof links)[number]) => {
      const light = kit.asset(`social-${l.icon}.png`), dark = kit.asset(`social-${l.icon}-dark.png`);
      const image = (src: string, classes: string, style: string) => `<img class="${classes}" src="${kit.esc(src)}" alt="${kit.esc(l.label)}" width="44" height="44" style="width:auto;min-width:44px;height:44px;border:0;font-family:${kit.font};font-size:12px;line-height:44px;color:${kit.bgInk};${style}">`;
      return `<a href="${kit.esc(l.url)}" style="display:inline-block;margin:0 5px;border-radius:22px;text-decoration:none">${light ? image(light, "em-day", "display:block") : kit.esc(l.label)}${dark ? `<!--[if !mso]><!-->${image(dark, "em-night", "display:none")}<!--<![endif]-->` : ""}</a>`;
    };
    return { html: kit.fullRow(`<div style="padding:26px 0 0;text-align:center">${links.map(icon).join("")}</div>`), text: links.map(l => `${l.label}: ${l.url}`).join("\n") };
  },
});
