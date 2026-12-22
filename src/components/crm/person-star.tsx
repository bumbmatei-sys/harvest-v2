"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useCrmRequest } from "./request";

/**
 * The star toggle of a People row and a person's record (founder, 4 Dec 2026; prototype contacts() star). The same control as the Office mail star (mail-thread.tsx, on
 * the shared Button with the filled warning-tone Star when on), as a 44px ghost icon button beside the row link. Stars are per member (0194).
 * The change shows at once; a refused request puts it back and says so. The page refreshes so the Starred chip's list follows.
 */
export function PersonStar({ tenantId, contactId, name, starred: initial, className }: { tenantId: string; contactId: string; name: string; starred: boolean; /** Placement only (the desktop table and record draw it smaller). */ className?: string }) {
  const t = useTranslations("Crm");
  const router = useRouter();
  const request = useCrmRequest();
  const [starred, setStarred] = useState(initial), [seen, setSeen] = useState(initial), [busy, setBusy] = useState(false);
  if (initial !== seen) { setSeen(initial); setStarred(initial); }
  async function toggle() {
    const next = !starred;
    setStarred(next); setBusy(true);
    const result = await request(`/api/workspaces/${tenantId}/contacts/${contactId}/star`, { method: "PUT", body: { starred: next } });
    setBusy(false);
    if (!result.ok) { setStarred(!next); notify.error(result.error); return; }
    router.refresh();
  }
  return <Button type="button" variant="ghost" size="icon" data-person-star aria-pressed={starred} disabled={busy} aria-label={t(starred ? "unstarPerson" : "starPerson", { name })}
    className={cn("size-11 shrink-0 rounded-full text-muted-foreground", className)} onClick={() => void toggle()}>
    <Star aria-hidden="true" className={cn("size-[18px]", starred && "fill-current text-warning")} /></Button>;
}
