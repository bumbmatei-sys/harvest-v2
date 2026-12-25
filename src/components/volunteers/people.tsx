/** Derived from Shadcn UI Kit item list-block24 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the stacked avatar group with a "+N" count. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { assigneeName, initials, type RosterAssignment } from "@/lib/volunteer-roster-ui";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import type { RosterContext } from "./volunteers-screen";

export type ShiftPerson = { assignment: RosterAssignment; name: string | null; mine: boolean };
/** The people on a shift the viewer may see, with their names when known (members see only their own place). */
export function shiftPeople(context: Pick<RosterContext, "roster" | "names" | "me">, slotId: string): ShiftPerson[] {
  return context.roster.assignments.filter((assignment) => assignment.slotId === slotId)
    .map((assignment) => ({ assignment, name: assigneeName(assignment, context.names, context.roster.volunteers), mine: assignment.userId === context.me }));
}

/** Up to three initials avatars and a "+N" count; an unknown name shows "?" and is read as "Volunteer". */
export function PersonAvatars({ names, max = 3 }: { names: (string | null)[]; max?: number }) {
  const t = useTranslations("Volunteers");
  if (!names.length) return null;
  const label = names.map((name) => name ?? t("volunteer")).join(", ");
  return <AvatarGroup aria-label={label} role="img" className="-space-x-1" data-person-avatars="">
    {names.slice(0, max).map((name, index) => <Avatar key={index} size="sm"><AvatarFallback>{initials(name)}</AvatarFallback></Avatar>)}
    {names.length > max && <AvatarGroupCount className="text-xs">{t("morePeople", { count: names.length - max })}</AvatarGroupCount>}
  </AvatarGroup>;
}

/** One person row: initials avatar, the name (or "Volunteer"), and an optional trailing control. */
export function PersonRow({ name, you = false, mark, note, children }: { name: string | null; you?: boolean; /** In the circle in place of initials, for a row that names nobody. */ mark?: React.ReactNode; /** A second line under the name, wrapped in full. */ note?: React.ReactNode; children?: React.ReactNode }) {
  const t = useTranslations("Volunteers");
  return <div className="flex min-h-11 items-center justify-between gap-3 py-1.5">
    <div className="flex min-w-0 items-center gap-3">
      <Avatar className="border"><AvatarFallback className="text-xs">{mark ?? initials(name)}</AvatarFallback></Avatar>
      <span className="min-w-0"><span className="block truncate text-sm font-medium">{name ?? t("volunteer")}{you && <span className="ms-1.5 font-normal text-muted-foreground">{t("youTag")}</span>}</span>{note}</span>
    </div>
    {children}
  </div>;
}
