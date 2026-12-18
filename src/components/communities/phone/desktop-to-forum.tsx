"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** The Overview is a phone screen; on a wide screen the community's home stays the forum (as before the Overview existed). */
export function DesktopToForum({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => { if (window.matchMedia("(min-width: 1024px)").matches) router.replace(href); }, [href, router]);
  return null;
}
