"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** The colour of the phone's status bar in the installed app (and of the browser's own bar): the app's header as it is painted now, else the page. */
function headerColour(): string {
  const header = [...document.querySelectorAll<HTMLElement>(".phone-header-curve")].find((element) => element.getClientRects().length > 0);
  const painted = header && getComputedStyle(header).backgroundColor;
  if (painted && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(painted)) return painted;
  const probe = document.createElement("i");
  probe.style.backgroundColor = window.matchMedia("(max-width: 1023.98px)").matches && header ? "var(--phone-header-bg, var(--hv-header))" : "var(--shell-canvas, var(--background))";
  document.body.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}

/** Any CSS colour (a color-mix included) as #rrggbb, which every browser reads in a meta tag. */
function hex(colour: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = colour; context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((value) => value!.toString(16).padStart(2, "0")).join("")}`;
}

/** Keeps `<meta name="theme-color">` in step with the page's theme (light, dark and every palette) and with the screen on top. */
export function ThemeColor() {
  const path = usePathname();
  useEffect(() => {
    let frame = 0;
    const paint = () => {
      const value = hex(headerColour());
      if (!value) return;
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement("meta"); meta.name = "theme-color"; document.head.append(meta); }
      if (meta.content !== value) meta.content = value;
    };
    const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(paint); };
    soon();
    // A screen that streams in draws its header a little later.
    const late = [300, 1200].map((ms) => window.setTimeout(soon, ms));
    const watch = new MutationObserver(soon);
    watch.observe(document.documentElement, { attributes: true });
    const wide = window.matchMedia("(max-width: 1023.98px)");
    wide.addEventListener("change", soon);
    return () => { cancelAnimationFrame(frame); late.forEach(clearTimeout); watch.disconnect(); wide.removeEventListener("change", soon); };
  }, [path]);
  return null;
}
