"use client";
import { useSyncExternalStore, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { communityReturnKey, communityReturnPrefix, ministryReturn, toOwn, validReturn } from "@/lib/community-embed";

const storage = () => { try { return window.sessionStorage; } catch { return undefined; } };

/** Remembers, for this browser tab, that the person opened this community from the ministry app (see `ministryReturn`). */
export function rememberCommunityReturn(slug: string, href: string | null) {
  const store = storage();
  if (!store) return;
  try { if (href) store.setItem(communityReturnKey(slug), href); else store.removeItem(communityReturnKey(slug)); } catch { /* Ignore blocked storage. */ }
}

/** Forgets every remembered return: the person is in the free app now, so its communities go back to My communities again. */
export function forgetCommunityReturns() {
  const store = storage();
  if (!store) return;
  try { for (const key of Object.keys(store)) if (key.startsWith(communityReturnPrefix)) store.removeItem(key); } catch { /* Ignore blocked storage. */ }
}

/** Where the community's back button and Leave go: the ministry page the person came from, else My communities in the free app. */
export function useCommunityReturn(slug: string) {
  // Read on the client after hydration (the server has no tab storage, so it renders My communities); nothing outside this tab changes it.
  const href = useSyncExternalStore(subscribeNever, () => { try { return validReturn(storage()?.getItem(communityReturnKey(slug))); } catch { return null; } }, () => null);
  return { href: href ?? "/account/communities", ministry: href !== null };
}
const subscribeNever = () => () => {};

/**
 * A link from the ministry app to a community's ministry address (`base`, from `communityEmbedBase`). The desktop opens it there, in the ministry shell.
 * A phone goes straight to the community's own address (where the ministry address would forward it anyway), so the ministry screen is not drawn
 * first only to be left, and the community's back button returns to the ministry page this came from.
 */
export function useOpenFromMinistry() {
  const router = useRouter();
  return (event: MouseEvent<HTMLAnchorElement>, slug: string, base: string) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!window.matchMedia("(max-width: 1023.98px)").matches) return;
    event.preventDefault();
    const url = new URL(event.currentTarget.href);
    rememberCommunityReturn(slug, ministryReturn(base));
    router.push(`${toOwn(url.pathname, slug, base)}${url.search}${url.hash}`);
  };
}
