/* eslint-disable @next/next/no-img-element -- static pictures from public/, at a fixed size; next/image adds nothing here. */
import { cn } from "@/lib/utils";

/**
 * One picture of a real app screen in the thin phone frame (docs/design/reference/onboarding-new/README.md). It takes a light and a dark file and an alt
 * text, so a picture can be replaced by making a new file; both are 600 x 1299, and the theme shows one.
 */
export function PhoneShot({ light, dark, alt = "", eager = false, className }: { light: string; dark: string; alt?: string; eager?: boolean; className?: string }) {
  const shared = { width: 600, height: 1299, loading: eager ? "eager" : "lazy", decoding: "async" } as const;
  return <div className={cn("ob-phone", className)}>
    <img {...shared} alt={alt} src={light} className="ob-shot dark:hidden" />
    <img {...shared} alt={alt} src={dark} className="ob-shot hidden dark:block" />
  </div>;
}

export const shotFiles = (name: string) => ({ light: `/onboarding/${name}-light.webp`, dark: `/onboarding/${name}-dark.webp` });
