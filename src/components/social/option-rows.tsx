/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/settings/notifications/page.tsx; code written for Harvest, no kit code copied. */
"use client";
import { useId } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ConnectionView } from "@/lib/social/api";
import { sharedSupport, type DestinationOptions, type SharedOptions } from "@/lib/social/composer-state";
import type { DraftType, SocialPlatform } from "@/lib/social/platforms";
import { PlatformLogo } from "@/components/social/platform-logo";
import { supportsAutoDm, type ComposerAutoDm } from "@/lib/social/auto-dm-composer";
import { unusedSettings } from "@/lib/social/phone-composer";
import { promotionalFlags } from "@/lib/social/auto-dm-ui";
import { StatusBadge } from "@/components/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** The option row of the kit's settings form, divided by thin lines inside one card: title and a line about where it applies on the left, the control on the right, details below when on. */
function OptionRow({ id, title, applies, checked, onChecked, children, badge }: {
  id: string; title: string; applies: readonly SocialPlatform[]; checked?: boolean; onChecked?: (value: boolean) => void; children?: React.ReactNode; badge?: React.ReactNode;
}) {
  const t = useTranslations("SocialPublish.options");
  return <div data-testid="option-row" data-state={checked ? "on" : "off"}>
    <div className="flex min-h-14 items-center justify-between gap-3 py-2">
      <label htmlFor={id} className={cn("flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5", onChecked && "cursor-pointer")}>
        <span className="flex items-center gap-2 text-sm font-medium">{title}{badge}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{t("appliesTo")}{applies.map((platform) => <PlatformLogo colored key={platform} platform={platform} className="size-3.5" />)}</span>
      </label>
      {onChecked && <Switch id={id} checked={!!checked} onCheckedChange={onChecked} />}
    </div>
    {children && (checked || !onChecked) && <div className="space-y-2 pb-3">{children}</div>}
  </div>;
}

/**
 * The option rows of the composer: first comment, auto repost, made with AI, link and, for TikTok, who can view and the consent. A row applies to every
 * selected account that supports it, and says which; when none of them does, it is not shown.
 */
export function OptionRows({ hideFirstComment = false, connections, type, mode, shared, onShared, tiktok, onTiktok, tenantId, autoDm, onAutoDm }: {
  /** On one network's tab its own card has the first comment. */ hideFirstComment?: boolean;
  connections: readonly ConnectionView[]; type: DraftType; mode: "none" | "image" | "video"; shared: SharedOptions; onShared: (next: SharedOptions) => void;
  tiktok?: DestinationOptions; onTiktok: (patch: Partial<DestinationOptions>) => void;
  /** The Auto-DM row: a comment-keyword rule created for each Instagram or Facebook post when the post is scheduled or published. */
  tenantId?: string; autoDm?: ComposerAutoDm; onAutoDm?: (next: ComposerAutoDm) => void;
}) {
  const t = useTranslations("SocialPublish.options"), id = useId();
  const set = (patch: Partial<SharedOptions>) => onShared({ ...shared, ...patch });
  const who = (key: "firstComment" | "repost" | "madeWithAi" | "link") => connections.filter((connection) => sharedSupport(connection, type, mode)[key]).map((connection) => connection.platform);
  const allFirst = who("firstComment");
  const first = hideFirstComment ? [] : allFirst, repost = who("repost"), ai = who("madeWithAi"), link = who("link");
  const field = "min-h-11 lg:min-h-9";
  const unused = unusedSettings(shared, { firstComment: allFirst.length > 0, repost: repost.length > 0, madeWithAi: ai.length > 0, link: link.length > 0,
    autoDm: type === "post" && connections.some((connection) => supportsAutoDm(connection.platform)) }, autoDm);
  return <div className="divide-y empty:hidden" data-testid="option-rows">
    {unused.length > 0 && <p className="py-2 text-sm text-muted-foreground" data-testid="unused-settings">{t("unused", { names: unused.map((key) => t(key)).join(", ") })}</p>}
    {first.length > 0 && <OptionRow id={`${id}-comment`} title={t("firstComment")} applies={first} checked={shared.firstCommentOn} onChecked={(firstCommentOn) => set({ firstCommentOn })}>
      <Textarea aria-label={t("firstComment")} value={shared.firstComment} onChange={(event) => set({ firstComment: event.target.value })} className="min-h-20 resize-none" />
    </OptionRow>}
    {repost.length > 0 && <OptionRow id={`${id}-repost`} title={t("repost")} applies={repost} checked={shared.repostOn} onChecked={(repostOn) => set({ repostOn })}>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1 text-sm">{t("everyDays")}<Input type="number" min={7} max={365} value={shared.repostDays} onChange={(event) => set({ repostDays: event.target.value })} className={field} /></label>
        <label className="space-y-1 text-sm">{t("stopRule")}<NativeSelect value={shared.stopKind} onChange={(event) => set({ stopKind: event.target.value as "count" | "date" })} className={field}>
          <NativeSelectOption value="count">{t("stopAfterCopies")}</NativeSelectOption><NativeSelectOption value="date">{t("stopOnDate")}</NativeSelectOption></NativeSelect></label>
        {shared.stopKind === "count"
          ? <label className="space-y-1 text-sm">{t("copies")}<Input type="number" min={1} max={52} value={shared.stopCopies} onChange={(event) => set({ stopCopies: event.target.value })} className={field} /></label>
          : <label className="space-y-1 text-sm">{t("until")}<Input type="date" value={shared.stopUntil} onChange={(event) => set({ stopUntil: event.target.value })} className={field} /></label>}
      </div>
    </OptionRow>}
    {ai.length > 0 && <OptionRow id={`${id}-ai`} title={t("madeWithAi")} applies={ai} checked={shared.madeWithAi} onChecked={(madeWithAi) => set({ madeWithAi })} />}
    {link.length > 0 && <OptionRow id={`${id}-link`} title={t("link")} applies={link}>
      <Input type="url" inputMode="url" aria-label={t("link")} value={shared.linkUrl} onChange={(event) => set({ linkUrl: event.target.value })} className={field} />
    </OptionRow>}
    {autoDm && onAutoDm && tenantId && <AutoDmRow id={`${id}-autodm`} tenantId={tenantId} connections={connections} type={type} value={autoDm} onChange={onAutoDm} />}
    {tiktok && <OptionRow id={`${id}-tiktok`} title={t("tiktok")} applies={["tiktok"]} badge={<StatusBadge tone="warning" label={t("required")} />}>
      <label className="block space-y-1 text-sm">{t("privacy")}
        <NativeSelect value={tiktok.tiktokPrivacy} onChange={(event) => onTiktok({ tiktokPrivacy: event.target.value as DestinationOptions["tiktokPrivacy"] })} className={field}>
          <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
          <NativeSelectOption value="PUBLIC_TO_EVERYONE">{t("privacyPublic")}</NativeSelectOption><NativeSelectOption value="MUTUAL_FOLLOW_FRIENDS">{t("privacyFriends")}</NativeSelectOption>
          <NativeSelectOption value="FOLLOWER_OF_CREATOR">{t("privacyFollowers")}</NativeSelectOption><NativeSelectOption value="SELF_ONLY">{t("privacyOnlyMe")}</NativeSelectOption>
        </NativeSelect></label>
      <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-9"><Checkbox checked={tiktok.tiktokConfirmed} onCheckedChange={(checked) => onTiktok({ tiktokConfirmed: checked === true })} />{t("tiktokConfirm")}</label>
    </OptionRow>}
  </div>;
}

/** "Auto-DM people who comment a keyword": needs a keyword, the reply and the service-only confirmation; the rule is created off and is turned on from Auto-DM once the post is live. */
export function AutoDmRow({ id, tenantId, connections, type, value, onChange }: { id: string; tenantId: string; connections: readonly ConnectionView[]; type: DraftType; value: ComposerAutoDm; onChange: (next: ComposerAutoDm) => void }) {
  const t = useTranslations("SocialPublish.options"), applies = type === "post" ? connections.filter((connection) => supportsAutoDm(connection.platform)).map((connection) => connection.platform) : [];
  const flags = promotionalFlags(value.reply), field = "min-h-11 lg:min-h-9";
  if (!applies.length) return null;
  return <OptionRow id={id} title={t("autoDm")} applies={applies} checked={value.on} onChecked={(on) => onChange({ ...value, on })}
    badge={<StatusBadge tone="neutral" label={t("autoDmOff")} />}>
    <label className="block space-y-1 text-sm">{t("autoDmKeyword")}<Input value={value.keyword} maxLength={80} onChange={(event) => onChange({ ...value, keyword: event.target.value })} className={field} /></label>
    <label className="block space-y-1 text-sm">{t("autoDmReply")}<Textarea value={value.reply} maxLength={1000} onChange={(event) => onChange({ ...value, reply: event.target.value, attested: event.target.value === value.reply ? value.attested : false })} className="min-h-20" /></label>
    {flags.length > 0 && <p role="alert" className="text-xs text-warning" data-testid="autodm-flag">{t("autoDmFlagged", { words: flags.join(", ") })}</p>}
    <label className="flex min-h-11 items-start gap-2 text-sm"><Checkbox checked={value.attested} onCheckedChange={(checked) => onChange({ ...value, attested: checked === true })} className="mt-0.5" />{t("autoDmAttest")}</label>
    <p className="text-xs text-muted-foreground">{t("autoDmNote")} <Link href={`/workspaces/${tenantId}/social/auto-dm`} prefetch={false} className="underline">{t("autoDmOpen")}</Link></p>
  </OptionRow>;
}
