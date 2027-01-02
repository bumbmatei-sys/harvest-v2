/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1): the title pill. The round back button is button-group15's outline round button (free, approved 2026-12-01) through PhoneRoundButton. Local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { goUp } from "@/lib/go-up";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { PhoneRoundButton } from "./create-button";
import { Skeleton } from "@/components/ui/skeleton";

/** The round back button of the phone header on pages without section pills (detail, editor, settings): one level up, never back into a record just left. */
export function PhoneBackButton({ up }: { up: string }) {
  const t = useTranslations("ComponentsAppShell");
  const router = useRouter();
  return <PhoneRoundButton label={t("phoneBack")} data-phone-back className="lg:hidden" onClick={() => goUp(router, up)}>
    <ArrowLeft aria-hidden="true" className="size-[18px]" />
  </PhoneRoundButton>;
}

/** A heading's words without the count or status badge beside them: the phone bar shows the title only. */
const headingWords = (heading: Element | null) => heading && [...heading.childNodes]
  .filter((node) => !(node instanceof Element && node.matches('[data-slot="badge"]')))
  .map((node) => node.textContent).join("").trim();

/**
 * The page's own title, small plain text in the middle of the phone header (founder, 22 Dec 2026: no grey pill; no big page titles on the phone). It mirrors the
 * page's h1, which stays in the page for screen readers (visually hidden below lg by globals.css), so every screen gets it without its own change. A page that shows its own title (or none) marks its h1 `data-phone-untitled` and the bar keeps only the back button and the page's actions.
 * A page with several header buttons marks its h1 `data-phone-title-start`: the title then stands right after Back, cut off with an ellipsis, 8px before the buttons.
 */
export function PhonePageTitle({ pathname, pending = false }: { pathname: string; /** The next page is on its way and its name is not known yet. */ pending?: boolean }) {
  const [title, setTitle] = useState(""), [start, setStart] = useState(false);
  const slot = useRef<HTMLDivElement>(null), [inset, setInset] = useState({ left: 0, right: 0 });
  // The back button and the page's actions are rarely the same width: pad the wider gap's opposite side, so the title is centred on the screen.
  useEffect(() => {
    const own = slot.current, bar = own?.parentElement;
    if (!own || !bar) return;
    const measure = () => {
      const all = bar.getBoundingClientRect(), box = own.getBoundingClientRect();
      if (!box.width) return;
      const before = box.left - all.left, after = all.right - box.right;
      // Centring never takes the room the words need: the title moves off centre first, and is cut only when it cannot fit at all.
      const words = own.querySelector("[data-title-words]"), range = document.createRange();
      if (words) range.selectNodeContents(words);
      // The text's own width, rounded up: scrollWidth rounds to the nearest pixel, and a third of a pixel short is already "…".
      const spare = Math.max(0, box.width - (words ? Math.ceil(range.getBoundingClientRect().width) : 0));
      setInset({ left: Math.min(spare, Math.max(0, after - before)), right: Math.min(spare, Math.max(0, before - after)) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const node of [bar, own, ...bar.children]) observer.observe(node);
    return () => observer.disconnect();
  }, [pathname, title, start]);
  useEffect(() => {
    const content = document.querySelector("[data-shell-content]");
    if (!content) return;
    // A record page names its kind in the pill ("Person", prototype "Contact") and shows its own name large in the page (`data-phone-heading`).
    const read = () => {
      setStart(content.querySelector("[data-phone-title-start]") !== null);
      setTitle(content.querySelector("[data-phone-untitled]") ? "" : content.querySelector("[data-phone-heading]")?.getAttribute("data-phone-heading") ?? headingWords(content.querySelector("h1")) ?? "");
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(content, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);
  return <div ref={slot} data-phone-title aria-hidden="true" className="flex min-w-0 flex-1 lg:hidden">
    <div className={start ? "flex min-w-0 flex-1 justify-start pe-2" : "flex min-w-0 flex-1 justify-center"} style={start ? undefined : { paddingLeft: inset.left, paddingRight: inset.right }}>
      {pending ? <span className="inline-flex h-8 items-center"><Skeleton className="h-4 w-28 bg-foreground/10" /></span> : title && <span className="inline-flex h-8 min-w-0 max-w-full items-center text-[15px] font-medium"><span data-title-words="" className="truncate">{title}</span></span>}
    </div>
  </div>;
}
