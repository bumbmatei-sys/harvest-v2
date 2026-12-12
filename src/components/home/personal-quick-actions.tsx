/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1), through the + menu's tiles in create-menu.tsx (button-group15 outline button); re-approved for M10 on 2026-12-11. Local changes: docs/ui-sources.md. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { personalQuickActions } from "@/lib/personal-home";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";

/**
 * The personal Home's row of four square action tiles (Eden 31): the + menu's outline tiles (create-menu.tsx) squared, icon in the section accent
 * cycle over a short label. A fixed default set until M19 lets each person choose and order them.
 */
export function PersonalQuickActions({ labelledBy }: { labelledBy: string }) {
  const t = useTranslations("PersonalHome.quick");
  return <ul aria-labelledby={labelledBy} className="grid grid-cols-4 gap-2" data-personal-quick="">
    {personalQuickActions.map(({ id, label, icon: Icon, href }, index) => <li key={id} className="min-w-0">
      <Button asChild variant="outline" className="aspect-square h-auto min-h-11 w-full min-w-0 flex-col gap-1.5 whitespace-normal rounded-2xl bg-card px-1 py-2 text-xs font-normal">
        <Link href={href} prefetch={false} data-quick-action={id}>
          <Icon aria-hidden="true" className={`size-5 shrink-0 ${sectionAccentClasses[sectionAccent(index)].icon}`} />
          <span className="max-w-full truncate">{t(label)}</span>
        </Link>
      </Button>
    </li>)}
  </ul>;
}
