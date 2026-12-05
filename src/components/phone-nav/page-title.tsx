/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1): the title pill. The round back button is button-group15's outline round button (free, approved 2026-12-01) through PhoneRoundButton. Local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { PhoneRoundButton } from "./create-button";

/** The round back button of the phone header on pages without section pills (detail, editor, settings): history back, else the section's list. */
export function PhoneBackButton({ fallback }: { fallback: string }) {
  const t = useTranslations("ComponentsAppShell");
  const router = useRouter();
  return <PhoneRoundButton label={t("phoneBack")} data-phone-back className="lg:hidden" onClick={() => { if (window.history.length > 1) router.back(); else router.push(fallback); }}>
    <ArrowLeft aria-hidden="true" className="size-[18px]" />
  </PhoneRoundButton>;
}

/**
 * The page's own title, small, in one pill in the middle of the phone header (founder's prototype: no big page titles on the phone). It mirrors the
 * page's h1, which stays in the page for screen readers (visually hidden below lg by globals.css), so every screen gets it without its own change. A page that shows its own title (or none) marks its h1 `data-phone-untitled` and the bar keeps only the back button and the page's actions.
 */
export function PhonePageTitle({ pathname }: { pathname: string }) {
  const [title, setTitle] = useState("");
  useEffect(() => {
    const content = document.querySelector("[data-shell-content]");
    if (!content) return;
    // A record page names its kind in the pill ("Person", prototype "Contact") and shows its own name large in the page (`data-phone-heading`).
    const read = () => setTitle(content.querySelector("[data-phone-untitled]") ? "" : content.querySelector("[data-phone-heading]")?.getAttribute("data-phone-heading") ?? content.querySelector("h1")?.textContent?.trim() ?? "");
    read();
    const observer = new MutationObserver(read);
    observer.observe(content, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);
  return <div data-phone-title aria-hidden="true" className="flex min-w-0 flex-1 justify-center lg:hidden">
    {title && <span className="inline-flex h-8 min-w-0 max-w-full items-center rounded-full bg-muted px-3 text-xs font-medium"><span className="truncate">{title}</span></span>}
  </div>;
}
