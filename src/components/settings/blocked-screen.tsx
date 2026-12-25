"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { request } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import type { BlockedPerson } from "@/server/account-blocked";

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => [...part][0]).join("").toUpperCase();
const key = (person: BlockedPerson) => `${person.slug}:${person.userId}`;

/** Settings > Privacy > Blocked people: each one by the name they use in that community, with Unblock. */
export function BlockedScreen() {
  const t = useTranslations("SettingsDialog.blocked");
  const [people, setPeople] = useState<BlockedPerson[] | null>(null), [busy, setBusy] = useState<string | null>(null), [failed, setFailed] = useState("");
  useEffect(() => {
    let live = true;
    void request<{ people: BlockedPerson[] }>("/api/account/blocked", { method: "GET" }).then((result) => {
      if (!live) return;
      // Without communities there is nobody to block.
      if (result.ok) setPeople(result.data.people); else if (result.status === 404) setPeople([]); else setFailed(result.error);
    });
    return () => { live = false; };
  }, []);

  async function unblock(person: BlockedPerson) {
    setBusy(key(person));
    const result = await request(`/api/communities/${encodeURIComponent(person.slug)}/chat/dms/blocks`, { method: "DELETE", body: { targetUserId: person.userId } });
    setBusy(null);
    if (!result.ok) { notify.error(result.error); return; }
    setPeople((now) => now?.filter((other) => key(other) !== key(person)) ?? now);
  }

  if (failed) return <p role="alert" className="max-w-xl px-1 text-sm text-destructive">{failed}</p>;
  if (!people) return <div className="flex max-w-xl justify-center py-10"><Spinner /></div>;
  if (people.length === 0) return <p className="max-w-xl px-1 text-sm text-muted-foreground" data-settings-screen="privacy/blocked">{t("empty")}</p>;
  return <Card className="max-w-xl gap-0 divide-y border-0 py-0 shadow-soft" data-settings-screen="privacy/blocked">
    {people.map((person) => <div key={key(person)} className="flex min-h-16 items-center gap-3 px-4 py-2" data-blocked-person="">
      <Avatar className="size-11"><AvatarFallback className="bg-[var(--hv-blue)]/10 font-semibold text-[color-mix(in_srgb,var(--hv-blue),black_25%)] dark:text-[color-mix(in_srgb,var(--hv-blue),white_45%)]">{initials(person.name)}</AvatarFallback></Avatar>
      <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{person.name}</span><span className="block truncate text-sm text-muted-foreground">{person.community}</span></span>
      <Button variant="secondary" className="min-h-11 shrink-0 rounded-full" disabled={busy === key(person)} onClick={() => void unblock(person)} aria-label={t("unblockName", { name: person.name, community: person.community })}>
        {busy === key(person) && <Spinner decorative size="sm" />}{t("unblock")}
      </Button>
    </div>)}
  </Card>;
}
