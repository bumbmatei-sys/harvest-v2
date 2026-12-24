/** Derived from Shadcn UI Kit item switch-card1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useId } from "react";
import { ArrowLeft, Link2, MessageCircle, Repeat2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/status-badge";
import { SettingsLink } from "@/components/settings/settings-link";
import { Button } from "@/components/ui/button";
import { AutoDmRow } from "@/components/social/option-rows";
import { supportsAutoDm, type ComposerAutoDm } from "@/lib/social/auto-dm-composer";
import type { ConnectionView } from "@/lib/social/api";
import { destinationOf, sharedSupport, type ComposerState, type DestinationOptions, type SharedOptions } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { titleLimit, titleRequired, unusedSettings } from "@/lib/social/phone-composer";
import type { SocialPlatform } from "@/lib/social/platforms";
import { cn } from "@/lib/utils";

/** One card of the kit's switch list: icon, label and a line on the left, the switch on the right, details below when on. Also used by the schedule form (M18). */
export function SettingCard({ id, icon: Icon, title, description, checked, onCheckedChange, disabled, children }: {
  id: string; icon: typeof Sparkles; title: string; description?: string; checked?: boolean; onCheckedChange?: (value: boolean) => void; disabled?: boolean; children?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-card" data-testid="phone-setting" data-state={disabled ? "unavailable" : checked ? "on" : "off"}>
      <div className="flex flex-row items-center justify-between gap-3 p-4">
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <Label htmlFor={id} className={cn("flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center gap-0.5", onCheckedChange && !disabled && "cursor-pointer")}>
          <span className={cn("text-base", disabled && "text-muted-foreground")}>{title}</span>
          {description && <span className="text-muted-foreground text-sm font-normal">{description}</span>}
        </Label>
        {onCheckedChange && <Switch id={id} checked={!disabled && !!checked} disabled={disabled} onCheckedChange={onCheckedChange} />}
      </div>
      {!disabled && children && (checked || !onCheckedChange) && <div className="space-y-2 border-t px-4 py-3">{children}</div>}
    </div>
  );
}

/**
 * Post settings as a full page (Eden 11): the required fields of the selected platforms first (titles, TikTok's who can view and consent), then one card
 * per option the desktop has: Made with AI, First comment, Auto repost, Link and the Auto-DM rule. A card none of the selected accounts takes is not
 * shown; what was already filled in there is kept and named in one line.
 */
export function PhonePostSettings({ tenantId, state, connections, mode, autoDm, onAutoDm, onShared, onOptions, onBack, onChooseAccounts }: {
  tenantId: string; state: ComposerState; connections: readonly ConnectionView[]; mode: "none" | "image" | "video"; autoDm: ComposerAutoDm; onAutoDm: (next: ComposerAutoDm) => void;
  onShared: (next: SharedOptions) => void; onOptions: (platform: SocialPlatform, patch: Partial<DestinationOptions>) => void; onBack: () => void; onChooseAccounts: () => void;
}) {
  const t = useTranslations("SocialPublish.phone"), o = useTranslations("SocialPublish.options"), id = useId();
  const shared = state.shared, set = (patch: Partial<SharedOptions>) => onShared({ ...shared, ...patch });
  const who = (key: "firstComment" | "repost" | "madeWithAi" | "link") => [...new Set(connections.filter((connection) => sharedSupport(connection, state.type, mode)[key]).map((connection) => platformLabels[connection.platform]))];
  const line = (names: string[]) => t("appliesTo", { platforms: names.join(", ") });
  const first = who("firstComment"), repost = who("repost"), ai = who("madeWithAi"), link = who("link");
  const autoDmTaken = state.type === "post" && connections.some((connection) => supportsAutoDm(connection.platform));
  const unused = unusedSettings(shared, { firstComment: first.length > 0, repost: repost.length > 0, madeWithAi: ai.length > 0, link: link.length > 0, autoDm: autoDmTaken }, autoDm);
  const nothing = !first.length && !repost.length && !ai.length && !link.length && !autoDmTaken;
  const titled = [...new Set(connections.map((connection) => connection.platform))].filter((platform) => titleRequired(platform) || state.type === "article");
  const tiktok = connections.some((connection) => connection.platform === "tiktok") ? destinationOf(state, "tiktok").options : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="phone-post-settings">
      <header className="phone-header-curve relative z-10 mb-1 grid min-h-14 shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-1">
        <PhoneRoundButton label={t("back")} onClick={onBack}><ArrowLeft aria-hidden="true" className="size-[18px] rtl:rotate-180" /></PhoneRoundButton>
        {/* The phone shell hides every h1, so the title people see sits beside the one screen readers read. */}
        <h1 className="sr-only">{t("settingsTitle")}</h1>
        <div aria-hidden="true" className="min-w-0 truncate text-center text-base font-semibold" data-testid="post-settings-title">{t("settingsTitle")}</div>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {titled.map((platform) => {
          const value = destinationOf(state, platform).options.title, limit = titleLimit(platform), fieldId = `${id}-title-${platform}`;
          return <div key={platform} className="space-y-1.5" data-testid="phone-title-field">
            <div className="flex items-center gap-2"><Label htmlFor={fieldId}>{t("labelFor", { label: platform === "youtube" ? t("shortTitle") : t("title"), platform: platformLabels[platform] })}</Label>
              {titleRequired(platform) && <span className="text-xs font-medium text-destructive">{t("required")}</span>}
              {limit !== null && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{t("titleCount", { used: value.length, limit })}</span>}</div>
            <Input id={fieldId} value={value} maxLength={limit ?? undefined} placeholder={platform === "youtube" ? t("titleHint", { platform: platformLabels[platform] }) : undefined}
              aria-invalid={titleRequired(platform) && !value.trim() ? true : undefined} onChange={(event) => onOptions(platform, { title: event.target.value })} className="min-h-11" />
            {platform === "youtube" && <p className="text-xs text-muted-foreground">{t("titleNote")}</p>}
          </div>;
        })}
        {tiktok && <div className="space-y-2 rounded-2xl border bg-card p-4" data-testid="phone-tiktok">
          <div className="flex items-center gap-2"><Label htmlFor={`${id}-tiktok`} className="text-base">{t("labelFor", { label: o("privacy"), platform: o("tiktok") })}</Label><StatusBadge tone="warning" label={o("required")} /></div>
          <NativeSelect id={`${id}-tiktok`} value={tiktok.tiktokPrivacy} onChange={(event) => onOptions("tiktok", { tiktokPrivacy: event.target.value as DestinationOptions["tiktokPrivacy"] })} className="min-h-11 w-full">
            <NativeSelectOption value="">{o("choose")}</NativeSelectOption>
            <NativeSelectOption value="PUBLIC_TO_EVERYONE">{o("privacyPublic")}</NativeSelectOption><NativeSelectOption value="MUTUAL_FOLLOW_FRIENDS">{o("privacyFriends")}</NativeSelectOption>
            <NativeSelectOption value="FOLLOWER_OF_CREATOR">{o("privacyFollowers")}</NativeSelectOption><NativeSelectOption value="SELF_ONLY">{o("privacyOnlyMe")}</NativeSelectOption>
          </NativeSelect>
          <label className="flex min-h-11 items-center gap-2 text-sm"><Checkbox checked={tiktok.tiktokConfirmed} onCheckedChange={(checked) => onOptions("tiktok", { tiktokConfirmed: checked === true })} />{o("tiktokConfirm")}</label>
        </div>}
        {ai.length > 0 && <SettingCard id={`${id}-ai`} icon={Sparkles} title={o("madeWithAi")} description={t("madeWithAiNote")}
          checked={shared.madeWithAi} onCheckedChange={(madeWithAi) => set({ madeWithAi })} />}
        {first.length > 0 && <SettingCard id={`${id}-comment`} icon={MessageCircle} title={o("firstComment")} description={line(first)}
          checked={shared.firstCommentOn} onCheckedChange={(firstCommentOn) => set({ firstCommentOn })}>
          <Textarea aria-label={o("firstComment")} value={shared.firstComment} onChange={(event) => set({ firstComment: event.target.value })} className="min-h-20 resize-none" />
        </SettingCard>}
        {repost.length > 0 && <SettingCard id={`${id}-repost`} icon={Repeat2} title={t("labelFor", { label: o("repost"), platform: repost.join(", ") })}
          checked={shared.repostOn} onCheckedChange={(repostOn) => set({ repostOn })}>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-sm">{o("everyDays")}<Input type="number" min={7} max={365} value={shared.repostDays} onChange={(event) => set({ repostDays: event.target.value })} className="min-h-11" /></label>
            <label className="space-y-1 text-sm">{o("stopRule")}<NativeSelect value={shared.stopKind} onChange={(event) => set({ stopKind: event.target.value as "count" | "date" })} className="min-h-11 w-full">
              <NativeSelectOption value="count">{o("stopAfterCopies")}</NativeSelectOption><NativeSelectOption value="date">{o("stopOnDate")}</NativeSelectOption></NativeSelect></label>
            {shared.stopKind === "count"
              ? <label className="col-span-2 space-y-1 text-sm">{o("copies")}<Input type="number" min={1} max={52} value={shared.stopCopies} onChange={(event) => set({ stopCopies: event.target.value })} className="min-h-11" /></label>
              : <label className="col-span-2 space-y-1 text-sm">{o("until")}<Input type="date" value={shared.stopUntil} onChange={(event) => set({ stopUntil: event.target.value })} className="min-h-11" /></label>}
          </div>
        </SettingCard>}
        {link.length > 0 && <SettingCard id={`${id}-link`} icon={Link2} title={o("link")} description={line(link)}>
          <Input id={`${id}-link`} type="url" inputMode="url" aria-label={o("link")} value={shared.linkUrl} onChange={(event) => set({ linkUrl: event.target.value })} className="min-h-11" />
        </SettingCard>}
        <div className="rounded-2xl border bg-card px-4 empty:hidden">
          <AutoDmRow id={`${id}-autodm`} tenantId={tenantId} connections={connections} type={state.type} value={autoDm} onChange={onAutoDm} />
        </div>
        {connections.length > 0 && unused.length > 0 && <p className="px-1 text-sm text-muted-foreground" data-testid="unused-settings">{o("unused", { names: unused.map((key) => o(key)).join(", ") })}</p>}
        {connections.length === 0 ? <Button type="button" size="responsive" className="w-full rounded-full" onClick={onChooseAccounts}>{t("chooseAccounts")}</Button>
          : nothing && <Button asChild size="responsive" className="w-full rounded-full"><SettingsLink section="connections" href={`/workspaces/${tenantId}/social/accounts`}>{t("connectForSettings")}</SettingsLink></Button>}
      </div>
    </div>
  );
}
