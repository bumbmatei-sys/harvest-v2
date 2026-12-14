"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";

/**
 * A link that asks for its page ahead only when a mouse points at it or the keyboard reaches it, instead of Next's default of every link in view
 * (speed, 14 Dec). On staging every request may start a fresh server copy that spends 1 to 4 seconds of CPU loading the app, and the shell's links
 * in view made one request each on every page load (144 of 427 requests in an hour), so opening a page set off a burst of fresh copies. Touch does
 * not prefetch: the tap follows within moments anyway. For the shell's navigation; ordinary links keep Next's default.
 */
export function IntentLink({ href, onPointerEnter, onFocus, ...props }: Omit<ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string }) {
  const router = useRouter();
  return <Link {...props} href={href} prefetch={false}
    onPointerEnter={(event) => { if (event.pointerType === "mouse") router.prefetch(href); onPointerEnter?.(event); }}
    onFocus={(event) => { router.prefetch(href); onFocus?.(event); }} />;
}
