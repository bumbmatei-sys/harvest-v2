import type { BioIcon } from "@/lib/link-in-bio";

/**
 * What a pasted address says about itself, worked out on the device; nothing is fetched. A missing https:// is filled in; `url` is null while the text
 * cannot be a web address (the field says so).
 */
export type PastedLink = { url: string | null; name: string; icon: BioIcon | null };
const known: { hosts: string[]; name: string; icon: BioIcon }[] = [
  { hosts: ["instagram.com"], name: "Instagram", icon: "globe" },
  { hosts: ["youtube.com", "youtu.be"], name: "YouTube", icon: "video" },
  { hosts: ["vimeo.com"], name: "Vimeo", icon: "video" },
  { hosts: ["facebook.com", "fb.com"], name: "Facebook", icon: "globe" },
  { hosts: ["wa.me", "whatsapp.com"], name: "WhatsApp", icon: "phone" },
  { hosts: ["tiktok.com"], name: "TikTok", icon: "video" },
  { hosts: ["open.spotify.com", "podcasts.apple.com", "soundcloud.com"], name: "Podcast", icon: "music" },
  { hosts: ["maps.google.com", "maps.apple.com", "openstreetmap.org"], name: "Map", icon: "map" },
];
export function pastedLink(text: string): PastedLink {
  const typed = text.trim(), none = { url: null, name: "", icon: null };
  if (!typed || /\s/.test(typed)) return none;
  // Another scheme (mailto:, javascript:, http:) is not turned into a web address.
  const scheme = /^([a-z][a-z0-9+.-]*):(?!\d)/i.exec(typed)?.[1]?.toLowerCase();
  if (scheme && scheme !== "https") return none;
  let address: URL;
  try { address = new URL(scheme ? typed : `https://${typed}`); } catch { return none; }
  const host = address.hostname.replace(/^www\./, "");
  if (!/^[^.]+(\.[^.]+)+$/.test(host) || address.username || address.password) return none;
  const match = known.find((entry) => entry.hosts.some((name) => host === name || host.endsWith(`.${name}`)));
  if (/\.pdf$/i.test(address.pathname)) return { url: address.href, name: "PDF", icon: "book" };
  return { url: address.href, name: match?.name ?? host, icon: match?.icon ?? "globe" };
}

/** A link field left with an address that lacks https:// gets it; anything that is not an address stays as typed. */
export const withHttps = (text: string) => pastedLink(text).url ?? text;

/** A link left without a label goes out under the name of the site it points to; the field itself stays empty. */
export function withLinkNames<D extends { blocks: { type: string }[] }>(definition: D): D {
  const bare = (block: unknown) => block as { type: string; label: string; url: string };
  const needs = definition.blocks.some((block) => block.type === "link" && !bare(block).label.trim() && pastedLink(bare(block).url).url);
  return needs ? { ...definition, blocks: definition.blocks.map((block) => block.type === "link" && !bare(block).label.trim() && pastedLink(bare(block).url).url
    ? { ...block, label: pastedLink(bare(block).url).name.slice(0, 80) } : block) } : definition;
}
