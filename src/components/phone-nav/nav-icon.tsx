import {
  Activity, ArrowLeftRight, Bell, Bookmark, ChartColumn, ChartLine, ChartNoAxesColumn, ChartNoAxesCombined, ClipboardPen, Cloud, Download, Flag, GraduationCap, Hash, Heart,
  House, Kanban, KeyRound, Landmark, LayoutGrid, LayoutList, LayoutTemplate, Library, Link2, ListChecks, ListOrdered, ListTodo, MessageCircle, MessageSquare, PenLine, Repeat,
  Rocket, Send, SlidersHorizontal, Sparkles, SquareKanban, Tag, TextCursorInput, Trophy, User, UserCheck, UserRound, UserRoundCheck, Users, UsersRound, Zap,
  type LucideIcon, type LucideProps,
} from "lucide-react";

/**
 * How an icon looks when its tab or page is open (founder, 3 Dec 2026: filled like iOS and Instagram tab bars; closed items stay outlined).
 * The default is "soft": the stroke stays over a 30% fill, which reads as filled and never loses inner lines, so an icon nobody has checked still
 * looks right. "solid" (fill="currentColor") is kept only for the allowlist below, each checked on the contact sheet at 40px and 18px in light and
 * dark; most lucide outline icons turn into blobs when solid. Line-only icons, which any fill turns into wedges, get a heavier stroke ("bold"); two
 * swap to a lucide sibling that fills cleanly. The outcome is listed in docs/ui-sources.md ("Open-state icons").
 */
export type Treatment = "solid" | "soft" | "bold" | { swap: LucideIcon; as: "solid" | "soft" };
/** Verified to fill cleanly: a closed silhouette with no inner detail that solid would hide. */
export const SOLID_ALLOWLIST: readonly LucideIcon[] = [Bell, Bookmark, Cloud, Flag, GraduationCap, Heart, House, KeyRound, Landmark, LayoutGrid, LayoutList, LayoutTemplate,
  ListTodo, MessageCircle, MessageSquare, PenLine, Rocket, Send, Sparkles, Tag, Trophy, User, UserCheck, UserRound, UserRoundCheck, Users, UsersRound, Zap];
/** Line-only icons (no closed shape worth filling). */
export const BOLD: readonly LucideIcon[] = [Activity, ArrowLeftRight, ChartColumn, ChartLine, ChartNoAxesColumn, ChartNoAxesCombined, ClipboardPen, Download, Hash, Library,
  Link2, ListOrdered, Repeat, SlidersHorizontal, TextCursorInput];
const treatments = new Map<LucideIcon, Treatment>([
  ...SOLID_ALLOWLIST.map((icon) => [icon, "solid"] as const), ...BOLD.map((icon) => [icon, "bold"] as const),
  [Kanban, { swap: SquareKanban, as: "soft" }], [ListChecks, { swap: ListTodo, as: "solid" }],
]);
export function activeIconTreatment(icon: LucideIcon): Treatment { return treatments.get(icon) ?? "soft"; }

/** The shared tab and page-pill icon: outlined when closed, filled when `active`. */
export function NavIcon({ icon, active, strokeWidth = 2, ...props }: Omit<LucideProps, "ref"> & { icon: LucideIcon; active: boolean }) {
  const treatment = active ? activeIconTreatment(icon) : "outline";
  const Icon = typeof treatment === "object" ? treatment.swap : icon;
  const kind = typeof treatment === "object" ? treatment.as : treatment;
  if (kind === "outline") return <Icon data-nav-icon="outline" strokeWidth={strokeWidth} {...props} />;
  const look = kind === "bold" ? { strokeWidth: 2.5 } : { fill: "currentColor", fillOpacity: kind === "soft" ? 0.3 : 1, strokeWidth };
  return <Icon data-nav-icon={kind} {...props} {...look} />;
}
