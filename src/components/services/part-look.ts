import { BookOpen, HeartHandshake, Megaphone, Mic, Music, type LucideIcon } from "lucide-react";
import type { PartKind } from "@/lib/service-order";
import type { PhoneTone } from "@/lib/phone-apps";

/** The kind only sets the icon, its colour and the extra row (a song has a key). */
export const partLook: Record<PartKind, { icon: LucideIcon; tone: PhoneTone }> = {
  song: { icon: Music, tone: "violet" }, reading: { icon: BookOpen, tone: "blue" }, message: { icon: Mic, tone: "rose" },
  prayer: { icon: HeartHandshake, tone: "green" }, other: { icon: Megaphone, tone: "orange" },
};
