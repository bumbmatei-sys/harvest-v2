"use client";
import { announceAccountsChanged } from "@/components/social/accounts-changed";
import { useEffect, useState } from "react";
import { Check, Plus, RefreshCw, ShieldAlert, Unplug } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { EmptyState } from "@/components/empty-state";
import { ResponsivePanel } from "@/components/responsive-panel";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { PlatformLogo } from "@/components/social/platform-logo";
import { ApprovalSetting } from "@/components/social/approval-panel";
import { useReason } from "@/components/social/use-reason";
import { useSocialData } from "@/components/social/use-social-data";
import { socialApi, SocialApiError, type Capabilities, type ConnectionView } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";
import { socialPlatforms, platformCapabilities, type SocialPlatform } from "@/lib/social/platforms";

type Level = "supported" | "conditional" | "unavailable";
const levelOf = (value: string): Level => value === "supported" || value === "conditional" ? value : "unavailable";
const abilities = (caps: Capabilities): { key: string; level: Level }[] => [
  { key: "post", level: levelOf(caps.postTypes.post) }, { key: "story", level: levelOf(caps.postTypes.story) }, { key: "article", level: levelOf(caps.postTypes.article) },
  { key: "firstComment", level: levelOf(caps.firstComment) }, { key: "repost", level: levelOf(caps.repost) }, { key: "madeWithAi", level: levelOf(caps.madeWithAi) },
  { key: "altText", level: levelOf(caps.altText) }, { key: "link", level: caps.link === "unavailable" ? "unavailable" : "supported" },
  { key: "comments", level: levelOf(caps.comments) }, { key: "dms", level: levelOf(caps.dms) },
];
/** Something is wrong: the provider says the account is failing or degraded, or it cannot be used although nobody switched it off. */
export const needsAttention = (connection: ConnectionView) => connection.health === "failing" || connection.health === "degraded"
  || (connection.status === "active" && connection.availability !== "available");
const nameOf = (connection: ConnectionView) => connection.displayName ?? platformLabels[connection.platform];

/**
 * Connected accounts as one grouped list: a row opens the account (its state, whether it is used for posting, what it can do, check again, disconnect). Linking an
 * account here is for the non-production test provider only (`testConnect`): no sign-in flow and no field that asks for a credential.
 */
export function AccountsBoard({ tenantId, testConnect, testCredential, embedded = false, platform: only }: { tenantId: string; testConnect: boolean; testCredential: string; /** Only this network's accounts (a Settings Connections detail). */ platform?: SocialPlatform; /** Inside the Settings pop-up: its panel owns the heading. */ embedded?: boolean }) {
  const t = useTranslations("SocialPublish.accounts"), caps = useTranslations("SocialPublish.capabilities"), reason = useReason(), locale = useLocale();
  const data = useSocialData(tenantId), api = socialApi(tenantId);
  const [busy, setBusy] = useState<string | null>(null), [addOpen, setAddOpen] = useState(false), [platform, setPlatform] = useState<SocialPlatform>("instagram"), [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ connection: ConnectionView; posts: number } | null>(null);
  // Closing the Settings pop-up tells the screen behind it to look again, however the account was connected.
  useEffect(() => embedded ? announceAccountsChanged : undefined, [embedded]);
  const shown = only ? data.connections.filter((connection) => connection.platform === only) : data.connections;
  const open = data.connections.find((connection) => connection.id === openId) ?? null;
  const taken = new Set(data.connections.map((connection) => connection.platform));
  const postable = socialPlatforms.filter((value) => platformCapabilities[value].postTypes.post !== "unavailable");
  async function patch(connection: ConnectionView, body: { enabled: boolean } | { refreshHealth: true }) {
    setBusy(connection.id); setError("");
    try { await api.patchConnection(connection.id, body); data.reload(); announceAccountsChanged(); }
    catch (cause) { // A refusal for the plan arrives as the server's own sentence.
      setError(cause instanceof SocialApiError && cause.unavailable ? t("notAvailableBody") : cause instanceof SocialApiError && cause.status === 403 && cause.said ? cause.said : reason(cause instanceof SocialApiError ? cause.code ?? "UNKNOWN" : "UNKNOWN")); }
    finally { setBusy(null); }
  }
  /** Ask how many waiting posts name the account first: the window says it before anything changes. */
  async function askDisconnect(connection: ConnectionView) {
    setBusy(connection.id); setError("");
    try { setLeaving({ connection, posts: (await api.connectionUse(connection.id)).scheduledPosts }); }
    catch (cause) { setError(reason(cause instanceof SocialApiError ? cause.code ?? "UNKNOWN" : "UNKNOWN")); }
    finally { setBusy(null); }
  }
  async function disconnect(connection: ConnectionView) {
    await api.disconnect(connection.id);
    setOpenId(null); data.reload(); announceAccountsChanged();
  }
  async function add() {
    setBusy("add"); setError("");
    try { await api.link({ provider: "fake", credential: testCredential, accountRef: `test-${platform}` }); setAddOpen(false); data.reload(); announceAccountsChanged(); }
    catch (cause) { setError(cause instanceof SocialApiError && cause.conflict ? t("alreadyLinked") : t("addFailed")); }
    finally { setBusy(null); }
  }
  const openAdd = () => { setError(""); setPlatform(postable.find((value) => !taken.has(value)) ?? "instagram"); setAddOpen(true); };
  // On a phone the shared full-screen header (as on Waiting); wider, the page's own title.
  const header = embedded ? null : <><div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={`/workspaces/${tenantId}/home`} /></div><h1 className="text-page-title font-semibold tracking-tight max-lg:hidden">{t("title")}</h1></>;
  const screen = embedded ? {} : { "data-phone-fullscreen": "", "data-builder-screen": "", "data-tablet-screen": "list" };
  if (data.state === "loading") return <div {...screen} className="max-w-xl space-y-4 max-lg:mx-auto max-lg:w-full" aria-busy="true">{header}<Skeleton className="h-40 w-full" /></div>;
  if (data.state === "unavailable") return <div {...screen} className="space-y-4">{header}<EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("notAvailableBody")} solid /></div>;
  if (data.state === "error") return <div {...screen} className="space-y-4">{header}<Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={data.reload}>{t("retry")}</Button></AlertDescription></Alert></div>;
  const rows: SettingsListRow[] = [
    ...(testConnect ? [{ id: "connect", kind: "open" as const, icon: Plus, label: t("connect"),
      onSelect: openAdd }] : []),
    ...shown.map((connection) => ({ id: connection.id, kind: "open" as const, icon: Plus, label: nameOf(connection), detail: platformLabels[connection.platform],
      leading: <span data-account={connection.platform}><PlatformLogo colored platform={connection.platform} className="size-5" /></span>,
      valueNode: needsAttention(connection) ? <span className="text-sm font-medium text-destructive">{t("needsAttention")}</span> : undefined,
      chevron: true, onSelect: () => { setError(""); setOpenId(connection.id); } })),
  ];
  return <div {...screen} className="min-w-0 max-w-xl space-y-4 max-lg:mx-auto max-lg:w-full">
    {header}
    {error && !open && !addOpen && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {shown.length === 0 ? <EmptyState illustration="emptyConnect" icon={ShieldAlert} title={t("empty")} description={testConnect ? undefined : t("emptyNoConnect")} solid
      action={testConnect ? <Button type="button" size="responsive" onClick={openAdd}><Plus aria-hidden="true" />{t("connect")}</Button> : undefined} />
      : <div data-testid="accounts-list"><SettingsList groups={[{ id: "accounts", rows }]} /></div>}
    {!only && <ApprovalSetting tenantId={tenantId} />}
    <ResponsivePanel open={open !== null} onOpenChange={(value) => { if (!value) setOpenId(null); }} title={open ? nameOf(open) : ""} name="data-account-panel" busy={busy !== null}>
      {open && <div className="space-y-4 px-1" data-testid="account-card" data-platform={open.platform}>
        <div className="space-y-1 px-1">
          <p className={needsAttention(open) ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"} data-testid="account-status">
            {open.healthCode ? reason(open.healthCode) : needsAttention(open) ? t("needsAttention") : open.status !== "active" ? t("off") : open.health === "healthy" ? t("working") : t("notChecked")}</p>
          {open.healthCheckedAt && <p className="text-xs text-muted-foreground">{t("checked", { time: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(open.healthCheckedAt)) })}</p>}
        </div>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <SettingsList groups={[
          { id: "use", rows: [{ id: "use", kind: "switch", icon: Check, plain: true, label: t("use"), checked: open.status === "active",
            disabled: busy === open.id || !["active", "disabled"].includes(open.status), onCheckedChange: (enabled) => void patch(open, { enabled }) }] },
          { id: "abilities", label: t("capabilities"), rows: abilities(open.capabilities).filter(({ level }) => level !== "unavailable").map(({ key, level }) => ({
            id: key, kind: "value" as const, icon: Check, plain: true, label: caps(key), detail: level === "conditional" ? caps("conditional") : undefined,
            valueNode: <Check className="size-4 text-success" aria-hidden="true" /> })) },
          { id: "actions", rows: [{ id: "check", kind: "open", icon: RefreshCw, label: t("checkAgain"), chevron: false, disabled: busy === open.id || open.status !== "active",
            onSelect: () => void patch(open, { refreshHealth: true }) },
          ...(["active", "disabled"].includes(open.status) ? [{ id: "disconnect", kind: "open" as const, icon: Unplug, plain: true, destructive: true, label: t("disconnect"), disabled: busy === open.id,
            onSelect: () => void askDisconnect(open) }] : [])] },
        ]} />
      </div>}
    </ResponsivePanel>
    <ConfirmDialog open={leaving !== null} onOpenChange={(value) => { if (!value) setLeaving(null); }} title={leaving ? t("disconnectTitle", { name: nameOf(leaving.connection) }) : ""}
      description={leaving ? t("disconnectBody", { count: leaving.posts }) : undefined} confirmLabel={t("disconnect")} cancelLabel={t("cancel")}
      onConfirm={async () => { if (leaving) await disconnect(leaving.connection); }} />
    <Dialog open={addOpen} onOpenChange={(value) => { if (busy !== "add") setAddOpen(value); }}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle>{t("addTest")}</DialogTitle><DialogDescription>{t("addTestLead")}</DialogDescription></DialogHeader>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <label className="block space-y-1 text-sm font-medium">{t("platform")}<NativeSelect value={platform} onChange={(event) => setPlatform(event.target.value as SocialPlatform)} className="min-h-11">
        {postable.filter((value) => !taken.has(value)).map((value) => <NativeSelectOption key={value} value={value}>{platformLabels[value]}</NativeSelectOption>)}</NativeSelect></label>
      <DialogFooter className="gap-2"><Button type="button" variant="outline" size="responsive" onClick={() => setAddOpen(false)}>{t("cancel")}</Button><Button type="button" size="responsive" aria-disabled={busy === "add" || taken.has(platform) || undefined} onClick={() => { if (!taken.has(platform)) void add(); }}>{t("addConfirm")}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
