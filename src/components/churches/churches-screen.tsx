"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Church, Search, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { request } from "@/hooks/use-request";
import type { PersonalChurch } from "@/server/personal-churches";

const tile = { icon: Church, tone: "teal" as const };
const place = (church: PersonalChurch) => { const first = church.locations[0]; return first ? [first.city, first.region].filter(Boolean).join(", ") : ""; };
const times = (church: PersonalChurch) => church.locations.flatMap((location) => location.serviceTimes).filter(Boolean);

/**
 * Churches (navigation reference, Personal → Churches): the verified directory as a list with All and Following chips, a search, a detail sheet and a Follow button.
 * The directory has no coordinates or language, so there is no distance and no language chip. Following is the person's own (`/api/account/churches`).
 */
export function ChurchesScreen({ initial }: { initial: PersonalChurch[] }) {
  const t = useTranslations("MyChurches"), shell = useTranslations("ComponentsAppShell");
  const [churches, setChurches] = useState(initial), [filter, setFilter] = useState<"all" | "following">("all"), [text, setText] = useState("");
  const [openId, setOpenId] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const wanted = text.trim().toLocaleLowerCase();
  const shown = churches.filter((church) => (filter === "all" || church.following)
    && (!wanted || [church.name, ...church.locations.flatMap((location) => [location.city, location.region ?? ""])].some((value) => value.toLocaleLowerCase().includes(wanted))));
  const current = churches.find((church) => church.ministryId === openId) ?? null;
  async function toggle(church: PersonalChurch) {
    setBusy(true); setError("");
    const result = await request<{ tenantId: string; following: boolean }>("/api/account/churches", { method: "POST", body: { tenantId: church.ministryId, follow: !church.following } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setChurches((list) => list.map((item) => item.ministryId === church.ministryId ? { ...item, following: result.data.following } : item));
  }
  const chips = (["all", "following"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  return <div className="space-y-4">
    <PhoneListHead className="flex min-w-0 flex-col gap-3">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <div role="search" {...phoneListSlot("lead")}>
        <InputGroup className="h-11 rounded-[12px]">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11" />
          {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11" aria-label={t("clearSearch")} onClick={() => setText("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
        </InputGroup>
      </div>
      <div {...phoneListSlot("chips")}><ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    {shown.length === 0 ? <EmptyState icon={Church} title={t(churches.length === 0 ? "empty" : filter === "following" && !wanted ? "emptyFollowing" : "emptyFiltered")} description={churches.length === 0 ? t("emptyDescription") : undefined} />
      : <ul aria-label={t("title")} className="flex flex-col">{shown.map((church) => <ChatListRow key={church.ministryId} active={null} onSelect={() => { setError(""); setOpenId(church.ministryId); }}
        className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium" buttonProps={{ "data-testid": "church-row", "data-following": church.following }}
        avatar={<AppTile app={tile} />} name={church.name}
        preview={<span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{[place(church), times(church)[0]].filter(Boolean).join(" · ") || t("noDetails")}</span>}
        trailing={church.following ? <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs">{t("following")}</Badge> : <ChevronRight className="text-muted-foreground size-4" aria-hidden="true" />} />)}</ul>}

    <PhoneSheet open={!!current} onOpenChange={(open) => { if (!open) { setOpenId(null); setError(""); } }}>
      {current && <PhoneSheetContent title={t("detailsTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-church-detail>
        <div className="flex flex-col gap-3 pb-2">
          <AppTile app={tile} className="size-14 rounded-[16px] [&_svg]:size-7" />
          <h2 className="text-[19px] font-semibold break-words">{current.name}</h2>
          {current.locations.map((location, index) => <p key={index} className="text-muted-foreground text-sm">{[location.name, [location.city, location.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>)}
          {times(current).length > 0 && <p className="text-sm">{t("serviceTimes", { times: times(current).join(" · ") })}</p>}
          {typeof current.fields.tradition === "string" && current.fields.tradition && <p className="text-sm">{current.fields.tradition}</p>}
          {typeof current.fields.description === "string" && current.fields.description && <p className="whitespace-pre-line break-words text-sm leading-relaxed">{current.fields.description}</p>}
          {typeof current.fields.website === "string" && /^https:\/\//.test(current.fields.website) && <a className="text-primary min-h-11 content-center break-all text-sm underline" href={current.fields.website} target="_blank" rel="noopener noreferrer">{t("website")}</a>}
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="button" disabled={busy} variant={current.following ? "secondary" : "default"} className={current.following ? "h-12 w-full rounded-[13px] text-sm font-semibold" : "h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40"}
            onClick={() => void toggle(current)}>{current.following ? t("unfollow") : t("follow")}</Button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
