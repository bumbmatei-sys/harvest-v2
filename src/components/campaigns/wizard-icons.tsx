import { BookOpen, Bus, CalendarCheck, CalendarDays, ChartColumn, Church, Clapperboard, ClipboardList, Compass, FolderOpen, HandCoins, HandHeart, HandHelping, Handshake,
  Mail, Map, Megaphone, MessagesSquare, Music, Network, Package, PiggyBank, QrCode, Receipt, Route, Share2, ShieldPlus, Sparkles, Sprout, SquareKanban, Users,
  type LucideIcon } from "lucide-react";
import type { DepartmentKey, ModuleKey } from "@/lib/campaign-wizard";
import type { PhoneTone } from "@/lib/phone-apps";
import type { Accent } from "@/lib/theme-registry";

type Mark = { icon: LucideIcon; accent: Accent; /** The tile colour in the New project drawers. */ tone: PhoneTone };

/**
 * Each department's chip on the Teams step: its own icon on a neutral tile, in the palette's primary accent (sage); money-related items use
 * the second supporting tone (blue). Both are section accents (one accent set, founder 3 Dec 2026). Decorative; the name is always beside it.
 */
export const departmentMarks: Record<DepartmentKey, Mark> = {
  campaign_leadership: { icon: Compass, accent: "primary", tone: "violet" },
  church_mobilization: { icon: Church, accent: "primary", tone: "indigo" },
  evangelistic_outreach: { icon: Megaphone, accent: "primary", tone: "orange" },
  prayer_intercession: { icon: HandHeart, accent: "primary", tone: "rose" },
  marketing_media: { icon: Clapperboard, accent: "primary", tone: "sky" },
  logistics_equipment: { icon: Package, accent: "primary", tone: "teal" },
  finance_fundraising: { icon: PiggyBank, accent: "support-2", tone: "fuchsia" },
  volunteers: { icon: Users, accent: "primary", tone: "green" },
  counseling: { icon: MessagesSquare, accent: "primary", tone: "blue" },
  discipleship_follow_up: { icon: BookOpen, accent: "primary", tone: "lime" },
  worship_production: { icon: Music, accent: "primary", tone: "gold" },
  security_medical: { icon: ShieldPlus, accent: "primary", tone: "rose" },
  transportation_hospitality: { icon: Bus, accent: "primary", tone: "slate" },
};

/** Each feature card's chip on the Features step. */
export const moduleMarks: Record<ModuleKey, Mark> = {
  tasks_boards: { icon: SquareKanban, accent: "primary", tone: "blue" },
  departments_teams: { icon: Network, accent: "primary", tone: "violet" },
  events_checkin: { icon: CalendarCheck, accent: "primary", tone: "rose" },
  volunteer_management: { icon: HandHelping, accent: "primary", tone: "green" },
  church_partnerships: { icon: Handshake, accent: "primary", tone: "violet" },
  church_maps: { icon: Map, accent: "primary", tone: "teal" },
  outreach_planning: { icon: Route, accent: "primary", tone: "orange" },
  social_marketing: { icon: Share2, accent: "primary", tone: "sky" },
  budget_expenses: { icon: Receipt, accent: "support-2", tone: "teal" },
  fundraising_donations: { icon: HandCoins, accent: "support-2", tone: "fuchsia" },
  registration_forms: { icon: ClipboardList, accent: "primary", tone: "indigo" },
  qr_response_forms: { icon: QrCode, accent: "primary", tone: "slate" },
  discipleship_follow_up: { icon: Sprout, accent: "primary", tone: "teal" },
  campaign_calendar: { icon: CalendarDays, accent: "primary", tone: "rose" },
  documents_files: { icon: FolderOpen, accent: "primary", tone: "slate" },
  communications: { icon: Mail, accent: "primary", tone: "blue" },
  campaign_analytics: { icon: ChartColumn, accent: "primary", tone: "gold" },
  ai_copilot: { icon: Sparkles, accent: "primary", tone: "violet" },
};
