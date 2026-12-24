"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, Eye, MessageCircle, Search, type LucideIcon } from "lucide-react";
import { useCrmRequest } from "@/components/crm/request";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { builderMainButton } from "@/components/builder/builder-phone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { PhoneTone } from "@/lib/phone-apps";

/** "Archive {name}?": what changes, in four lines, then the one button. Ministry owners only; the server checks it. */
export function ArchiveSheet({ tenantId, community, open, onOpenChange }: { tenantId: string; community: { id: string; name: string }; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("CommunityArchive"), request = useCrmRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function archive() {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/communities/${community.id}/archive`, { method: "POST", body: { archived: true } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onOpenChange(false);
    router.push(`/workspaces/${tenantId}/communities?view=archived`);
    router.refresh();
  }
  const points: { icon: LucideIcon; tone: PhoneTone; text: string }[] = [{ icon: Eye, tone: "blue", text: t("canRead") }, { icon: MessageCircle, tone: "orange", text: t("noPosting") },
    { icon: Search, tone: "violet", text: t("leaves") }, { icon: Archive, tone: "green", text: t("comesBack") }];
  return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent fit title={t("title", { name: community.name })} closeLabel={t("close")} className="overflow-y-auto" data-community-archive="">
      <div className="grid gap-3">
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <ul className="rounded-[18px] bg-[var(--hv-field)] px-3">{points.map((point) => <li key={point.text} className="flex min-h-14 items-center gap-3 border-b border-border py-2 last:border-b-0">
          <AppTile app={{ icon: point.icon, tone: point.tone }} className="size-9" /><span className="text-sm font-medium">{point.text}</span></li>)}</ul>
        <Button type="button" data-round="" className={builderMainButton} disabled={busy} onClick={() => void archive()}>{t("archive")}</Button>
        <PhoneSheetClose asChild><Button type="button" variant="link" className="min-h-11 text-foreground hover:no-underline">{t("cancel")}</Button></PhoneSheetClose>
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** "Bring back": the community is as it was, with the visibility it had. */
export function RestoreButton({ tenantId, community }: { tenantId: string; community: { id: string; name: string } }) {
  const t = useTranslations("CommunityArchive"), request = useCrmRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function restore() {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/communities/${community.id}/archive`, { method: "POST", body: { archived: false } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }
  return <>
    <Button type="button" variant="ghost" data-round="" className="min-h-11 rounded-full bg-primary/10 px-4 text-[var(--hv-accent-text)] hover:bg-primary/15 hover:text-[var(--hv-accent-text)]" disabled={busy} aria-label={t("bringBackNamed", { name: community.name })} onClick={() => void restore()}>{t("bringBack")}</Button>
    {error && <Alert variant="destructive" role="alert" className="w-full"><AlertDescription>{error}</AlertDescription></Alert>}
  </>;
}
