import { bioNetworks, type BioNetwork } from "./link-in-bio";

/** The networks a ministry's social links offer: link in bio's own list; "website" is the "Other link" here (the website has its own field). */
export const socialChoices = bioNetworks;

// Where a handle lives, per network; without an entry the address itself is needed.
const prefixes: Partial<Record<BioNetwork, string>> = { instagram: "https://instagram.com/", facebook: "https://facebook.com/", youtube: "https://youtube.com/@", x: "https://x.com/",
  tiktok: "https://tiktok.com/@", linkedin: "https://linkedin.com/company/", threads: "https://threads.net/@", whatsapp: "https://wa.me/" };
export const takesHandle = (network: BioNetwork) => network in prefixes;

const hosts: Partial<Record<BioNetwork, readonly string[]>> = { instagram: ["instagram.com"], facebook: ["facebook.com", "fb.com"], youtube: ["youtube.com", "youtu.be"], x: ["x.com", "twitter.com"],
  tiktok: ["tiktok.com"], linkedin: ["linkedin.com"], threads: ["threads.net", "threads.com"], whatsapp: ["wa.me", "whatsapp.com"] };

/**
 * The address for what was typed: a pasted address is kept (https is added where only the site was typed), a handle or phone number becomes the network's
 * https address. Null when it is neither, so the field can say so.
 */
export function socialUrl(network: BioNetwork, typed: string): string | null {
  const value = typed.trim();
  if (!value) return null;
  const address = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : /^[^\s/@]+\.[a-z]{2,}([/?#]|$)/i.test(value) && (value.includes("/") || !takesHandle(network) || value.startsWith("www.")) ? `https://${value}` : null;
  if (address) return URL.canParse(address) && new URL(address).protocol === "https:" && !/\s/.test(address) && !new URL(address).username ? address : null;
  const prefix = prefixes[network];
  if (!prefix) return null;
  if (network === "whatsapp") { const digits = value.replace(/[\s()+.-]/g, ""); return /^[1-9]\d{5,14}$/.test(digits) ? prefix + digits : null; }
  const handle = value.replace(/^@/, "");
  return /^[A-Za-z0-9._-]{1,100}$/.test(handle) ? prefix + handle : null;
}

/** The network a stored link belongs to, by its address first, then its label; anything else is "Other link". */
export function socialNetworkOf(link: { label: string; url: string }): BioNetwork {
  const host = URL.canParse(link.url) ? new URL(link.url).hostname.replace(/^www\./, "") : "";
  const byHost = socialChoices.find((network) => hosts[network]?.some((known) => host === known || host.endsWith(`.${known}`)));
  return byHost ?? socialChoices.find((network) => network !== "website" && network === link.label.trim().toLowerCase()) ?? "website";
}
