import type { LucideIcon, LucideProps } from "lucide-react";

/**
 * The shared tab and page-pill icon. Open or closed, it is the same lucide outline icon with no fill (founder, 11 Dec 2026, after the filled
 * treatments of 3 Dec left too many icons broken; Eden reference: the open tab is an outline icon on a soft rounded background). The open state is
 * carried by the caller's selection pill; the icon only draws a slightly heavier stroke, the same for every icon. See docs/ui-sources.md
 * ("Open-state icons").
 */
export const ACTIVE_STROKE_BONUS = 0.25;
export function NavIcon({ icon: Icon, active, strokeWidth = 2, ...props }: Omit<LucideProps, "ref"> & { icon: LucideIcon; active: boolean }) {
  const width = Number(strokeWidth) + (active ? ACTIVE_STROKE_BONUS : 0);
  return <Icon data-nav-icon={active ? "open" : "closed"} {...props} fill="none" strokeWidth={width} />;
}
