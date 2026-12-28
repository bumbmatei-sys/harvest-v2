"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { request } from "@/hooks/use-request";

/**
 * Follow on a ministry's public page, for a signed-in person. Following is private to them and signs them up for nothing. The button shows once the
 * server has said whether they follow, and stays away where following is switched off.
 */
export function FollowButton({ handle, signInHref, plain = false }: { handle: string; /** Words only, on the public page. */ plain?: boolean; /** A visitor who is not signed in gets a link to sign in and come back; nothing is followed for them. */ signInHref?: string }) {
  const t = useTranslations("PublicMinistry");
  const [following, setFollowing] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const ask = (follow: boolean | null) => request<{ following: boolean }>("/api/account/following", { method: "POST", body: { handle, follow } });
  useEffect(() => {
    if (signInHref) return;
    let live = true;
    void request<{ following: boolean }>("/api/account/following", { method: "POST", body: { handle, follow: null } })
      .then((result) => { if (live && result.ok) setFollowing(result.data.following); });
    return () => { live = false; };
  }, [handle, signInHref]);
  if (signInHref) return <div className="mt-3"><Button asChild size="sm" variant={plain ? "outline" : "default"} className="relative h-9 rounded-full px-4 after:absolute after:-inset-y-1.5 after:inset-x-0"><a href={signInHref}>{!plain && <Plus aria-hidden="true" />}{t("follow")}</a></Button></div>;
  if (following === null) return null;
  async function toggle() {
    setBusy(true); setFailed(false);
    const result = await ask(!following);
    if (result.ok) setFollowing(result.data.following); else setFailed(true);
    setBusy(false);
  }
  return <div className="mt-3 grid justify-items-start gap-1">
    <Button type="button" size="sm" variant={following ? "secondary" : plain ? "outline" : "default"} className="relative h-9 rounded-full px-4 after:absolute after:-inset-y-1.5 after:inset-x-0" aria-pressed={following} disabled={busy} onClick={() => void toggle()}>
      {!plain && (following ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />)}{t(following ? "following" : "follow")}
    </Button>
    {failed && <p role="alert" className="text-sm text-destructive">{t("followFailed")}</p>}
  </div>;
}
