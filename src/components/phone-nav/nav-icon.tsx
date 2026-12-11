import {
  AppWindow, BadgeDollarSign, Banknote, Bot, Building, Calendar, CalendarCheck, CalendarClock, CalendarDays, ChartColumn, ChartLine, ChartNoAxesCombined, ClipboardCheck,
  ClipboardList, ClipboardPen, Compass, ContactRound, FileText, FileUp, Handshake, HeartHandshake, Kanban, LayoutDashboard, Link2, ListChecks, ListTodo, Mail, MailPlus,
  MessageCircleReply, MessageSquareText, Newspaper, Package, ScanQrCode, Sheet, ShieldCheck, ShoppingBag, SquareKanban, Target, TextCursorInput, TicketPercent,
  Wallet, type LucideIcon, type LucideProps,
} from "lucide-react";

/**
 * How an icon looks when its tab or page is open (founder, 3 Dec 2026: filled like iOS and Instagram tab bars; closed items stay outlined).
 * The default is solid: the same icon with fill="currentColor". Icons whose inner lines vanish when solid keep the stroke over a 30% fill ("soft");
 * line-only icons, which a fill would turn into wedges, get a heavier stroke ("bold"); two swap to a lucide sibling that fills cleanly.
 * Checked visually at 40px in both treatments (docs/ui-sources.md lists the outcome).
 */
type Treatment = "solid" | "soft" | "bold" | { swap: LucideIcon; as: "solid" | "soft" };
const SOFT: LucideIcon[] = [AppWindow, BadgeDollarSign, Banknote, Bot, Building, Calendar, CalendarCheck, CalendarClock, CalendarDays, ClipboardCheck, ClipboardList, Compass,
  ContactRound, FileText, FileUp, Handshake, HeartHandshake, LayoutDashboard, Mail, MailPlus, MessageCircleReply, MessageSquareText, Newspaper, Package, ScanQrCode, Sheet,
  ShieldCheck, ShoppingBag, Target, TicketPercent, Wallet];
const BOLD: LucideIcon[] = [ChartColumn, ChartLine, ChartNoAxesCombined, ClipboardPen, Link2, TextCursorInput];
const treatments = new Map<LucideIcon, Treatment>([
  ...SOFT.map((icon) => [icon, "soft"] as const), ...BOLD.map((icon) => [icon, "bold"] as const),
  [Kanban, { swap: SquareKanban, as: "soft" }], [ListChecks, { swap: ListTodo, as: "solid" }],
]);
export function activeIconTreatment(icon: LucideIcon): Treatment { return treatments.get(icon) ?? "solid"; }

/** The shared tab and page-pill icon: outlined when closed, filled when `active`. */
export function NavIcon({ icon, active, strokeWidth = 2, ...props }: Omit<LucideProps, "ref"> & { icon: LucideIcon; active: boolean }) {
  const treatment = active ? activeIconTreatment(icon) : "outline";
  const Icon = typeof treatment === "object" ? treatment.swap : icon;
  const kind = typeof treatment === "object" ? treatment.as : treatment;
  if (kind === "outline") return <Icon data-nav-icon="outline" strokeWidth={strokeWidth} {...props} />;
  const look = kind === "bold" ? { strokeWidth: 2.5 } : { fill: "currentColor", fillOpacity: kind === "soft" ? 0.3 : 1, strokeWidth };
  return <Icon data-nav-icon={kind} {...props} {...look} />;
}
