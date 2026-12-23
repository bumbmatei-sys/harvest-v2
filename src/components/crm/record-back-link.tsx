"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recallQuery } from "@/lib/remembered-view";

const subscribe = () => () => {};

/** "All people", "All organizations", "Back to pipeline": to the list as it was left, with its search, filters and page (lib/remembered-view). */
export function RecordBackLink({ href, label }: { href: string; label: string }) {
  const query = useSyncExternalStore(subscribe, () => rememberedQuery(href), () => "");
  return <Button asChild variant="ghost" size="sm" className="-ml-2.5 h-7 gap-1.5 px-2.5 has-[>svg]:px-2.5 text-muted-foreground phone-page:hidden"><Link href={query ? `${href}?${query}` : href}><ArrowLeft aria-hidden="true" />{label}</Link></Button>;
}

function rememberedQuery(path: string) {
  try { return recallQuery(window.sessionStorage, path); } catch { return ""; }
}
