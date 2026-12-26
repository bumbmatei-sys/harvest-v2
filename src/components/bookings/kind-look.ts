import { MessageSquare, Phone, Video, type LucideIcon } from "lucide-react";
import type { PhoneTone } from "@/lib/phone-apps";
import type { BookingPlace } from "@/lib/booking";

/** The tile of a meeting, by where it happens (drawn: a speech bubble, a phone, a camera in their tones). */
export const kindLook: Record<BookingPlace, { icon: LucideIcon; tone: PhoneTone }> = { in_person: { icon: MessageSquare, tone: "blue" }, phone: { icon: Phone, tone: "green" }, video: { icon: Video, tone: "violet" } };
