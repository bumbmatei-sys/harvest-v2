/** Harvest-owned: the colour tile, the group and the one-line summary of each block in the phone builder. */
import { AlignLeft, Newspaper, CalendarDays, CalendarClock, CalendarHeart, Clock, Contact, HandCoins, Images, Info, Link2, Mail, MapPin, MessageCircle, Play, Quote, Radio, Share2, ShoppingBag, FileDown, ClipboardList, Users, type LucideIcon } from "lucide-react";
import type { BioBlock } from "@/lib/link-in-bio";
import type { PhoneTone } from "@/lib/phone-apps";

export type BuilderGroup = "content" | "action" | "ministry";
export const builderLooks: Record<BioBlock["type"], { icon: LucideIcon; tone: PhoneTone; group: BuilderGroup }> = {
  link: { icon: Link2, tone: "blue", group: "content" }, share: { icon: Share2, tone: "sky", group: "content" },
  text: { icon: AlignLeft, tone: "slate", group: "content" }, video: { icon: Play, tone: "rose", group: "content" }, gallery: { icon: Images, tone: "fuchsia", group: "content" },
  testimonials: { icon: Quote, tone: "violet", group: "content" }, catalog: { icon: ShoppingBag, tone: "orange", group: "content" }, files: { icon: FileDown, tone: "teal", group: "content" }, pdfs: { icon: FileDown, tone: "teal", group: "content" },
  message: { icon: MessageCircle, tone: "green", group: "action" }, giving: { icon: HandCoins, tone: "gold", group: "action" }, newsletter: { icon: Mail, tone: "indigo", group: "action" },
  event: { icon: CalendarDays, tone: "rose", group: "action" }, form: { icon: ClipboardList, tone: "lime", group: "action" }, live: { icon: Radio, tone: "rose", group: "action" }, stream: { icon: Radio, tone: "rose", group: "action" },
  countdown: { icon: Clock, tone: "orange", group: "action" },
  articles: { icon: Newspaper, tone: "blue", group: "content" },
  events: { icon: CalendarDays, tone: "rose", group: "content" },
  booking: { icon: CalendarHeart, tone: "green", group: "action" },
  community: { icon: Users, tone: "violet", group: "ministry" }, about: { icon: Info, tone: "blue", group: "ministry" }, services: { icon: CalendarClock, tone: "gold", group: "ministry" },
  locations: { icon: MapPin, tone: "green", group: "ministry" }, contacts: { icon: Contact, tone: "teal", group: "ministry" }, contact: { icon: Contact, tone: "teal", group: "ministry" },
  location: { icon: MapPin, tone: "green", group: "ministry" },
};

/** What is inside, when the block's own name does not already say it. */
export function blockSummary(block: BioBlock, label: string, typeName: string): string {
  if (block.type === "link") return block.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "") || typeName;
  if (block.type === "text") return block.body.split("\n")[0] || typeName;
  const own = "title" in block ? block.title.trim() : "";
  return label !== typeName ? typeName : own && own !== typeName ? own : "";
}
