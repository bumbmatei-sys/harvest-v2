"use client";
import { forwardRef, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import type { PhoneCreateGroup } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { PhoneCreateMenu } from "./create-menu";

/** The blue rounded-square add button of the founder's People reference: 54px, radius 18, a 25px white plus, a soft blue shadow. */
export const PhoneFabButton = forwardRef<HTMLButtonElement, React.ComponentProps<"button"> & { label: string }>(function PhoneFabButton({ label, className, ...props }, ref) {
  return <button ref={ref} type="button" data-phone-create data-phone-fab aria-label={label} className={cn("pointer-events-auto flex size-[54px] items-center justify-center rounded-[18px] bg-[var(--hv-blue)] text-primary-foreground shadow-[var(--hv-fab-shadow)] transition-transform active:scale-95", className)} {...props}>
    <Plus aria-hidden="true" className="size-[25px] stroke-[1.75]" />
  </button>;
});

/**
 * The phone's one add button (founder, 18 Dec 2026), at the right above the bottom bar. On a list screen it runs that screen's own add (the list header's add button,
 * hidden on the phone and still the one source of the create dialog) and shows only when the list has items: the empty state carries its own Add button. On any other
 * screen it opens the create menu.
 */
export function PhoneFab({ groups }: { groups: PhoneCreateGroup[] }) {
  const t = useTranslations("ComponentsAppShell");
  const pathname = usePathname();
  const [list, setList] = useState<{ add: HTMLElement | null; empty: boolean }>({ add: null, empty: false });
  useEffect(() => {
    const read = () => {
      const add = document.querySelector<HTMLElement>("main [data-phone-list-head] [data-list-add]");
      // Only an empty state that carries its own action (People: Add and Import) takes the add over; one without keeps the button.
      const empty = [...document.querySelectorAll("main [data-slot='empty']")].some((element) => element.querySelector("button, a") !== null);
      setList((current) => (current.add === add && current.empty === empty ? current : { add, empty }));
    };
    queueMicrotask(read);
    const content = document.querySelector("[data-shell-content]");
    if (!content) return;
    const observer = new MutationObserver(read);
    observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);
  if (list.add) return list.empty ? null : <PhoneFabButton label={t("phoneCreate")} onClick={() => list.add?.click()} />;
  return <PhoneCreateMenu groups={groups} trigger={<PhoneFabButton label={t("phoneCreate")} />} />;
}
