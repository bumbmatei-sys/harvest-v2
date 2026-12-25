/* Built to the founder's drawing (docs/design/reference/social, frame "Automatic message") from the shared phone header, round button, card, app tiles, menu and
 * buttons; the sheets hold the editor's own steps. No kit code. Notes: docs/ui-sources/auto-messages.md. */
"use client";
import { ChevronRight, Clock, Ellipsis, MessageSquare, Send, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { renderAutoDm, type AutoDmRule, type AutoDmTrigger } from "@/lib/social/auto-dm";
import { takesKeywords, type StepId } from "@/lib/social/auto-dm-ui";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

export type RulePart = Exclude<StepId, "review">;
const parts: readonly { id: RulePart; icon: typeof Clock; tone: PhoneTone; label: "when" | "words" | "reply" | "limits" }[] = [
  { id: "trigger", icon: MessageSquare, tone: "blue", label: "when" }, { id: "match", icon: Type, tone: "violet", label: "words" },
  { id: "response", icon: Send, tone: "green", label: "reply" }, { id: "limits", icon: Clock, tone: "orange", label: "limits" }];
const bubble = "block w-fit max-w-[85%] rounded-[16px] px-3 py-2 text-[13px] leading-[1.6] whitespace-pre-wrap break-words";

/** One line per row: what this part of the rule does now, in plain words. */
function useSummaries(rule: AutoDmRule): Record<RulePart, string> {
  const t = useTranslations("SocialAutoDm.phone");
  const scope = rule.postId !== null ? "harvest" : rule.postRef !== null ? "reference" : "any";
  const keyed: AutoDmTrigger[] = ["comment", "dm", "story_reply"];
  const hours = t(`hours.${rule.hours}`);
  return {
    trigger: rule.trigger === "comment" ? t("trigger.comment", { post: t(`post.${scope}`) }) : t(`trigger.${rule.trigger}`),
    match: !keyed.includes(rule.trigger) ? t("everyMessage") : rule.match.keywords.length ? rule.match.keywords.join(", ") : takesKeywords(rule.trigger) ? t("noWords") : t("everyMessage"),
    response: rule.response.text.trim() || t("noReply"),
    limits: t("limitsLine", { count: rule.recipientDaily, hours }),
  };
}

/** The "Try it" card: a sample of the exchange with the first name filled by a fixed example. Pressing it opens the test, where nothing is sent. */
function TryIt({ rule, onOpen }: { rule: AutoDmRule; onOpen: () => void }) {
  const t = useTranslations("SocialAutoDm");
  const word = rule.match.keywords[0];
  const reply = rule.response.text.trim() ? renderAutoDm(rule.response.text, "Example") : "";
  return <button type="button" onClick={onOpen} data-testid="open-test-mode" aria-label={t("phone.tryOpen")}
    className="block w-full rounded-2xl bg-[var(--hv-slot)] p-4 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <span className="mb-3 block text-[13px] font-semibold text-muted-foreground">{t("phone.tryIt")}</span>
    <span data-testid="dm-preview" className="block">
      {word && <span className={cn(bubble, "bg-card text-foreground")}>{word}</span>}
      {reply ? <span className={cn(bubble, "mt-2.5 ms-auto bg-action text-action-foreground")} data-testid="preview-dm">{reply}</span>
        : <span className={cn(bubble, "mt-2.5 ms-auto border border-dashed text-muted-foreground")}>{t("preview.empty")}</span>}
      {rule.response.quickReplies.filter((item) => item.title.trim()).map((item) => <span key={item.key} className={cn(bubble, "mt-1.5 ms-auto bg-action font-semibold text-action-foreground")}>{item.title}</span>)}
    </span>
  </button>;
}

export function RulePhone({ title, state, menu, notice, activity, rule, issues, showIssues, onPart, onTry, main, leave }: {
  title: string; state: string;
  menu: { id: string; label: string; onSelect: () => void }[];
  notice: React.ReactNode;
  /** Set on the activity view: it takes the place of the rows. */
  activity: React.ReactNode | null;
  rule: AutoDmRule; issues: Record<StepId, string[]>; /** Not on a brand-new message until the person tried to create it. */ showIssues: boolean; onPart: (part: RulePart) => void; onTry: () => void;
  main: { label: string; onPress: () => void; disabled: boolean; busy: boolean; outline?: boolean; note?: string; testId: string } | null;
  leave: { onBack: () => void; open: boolean; setOpen: (open: boolean) => void; confirm: () => void };
}) {
  const t = useTranslations("SocialAutoDm.phone"), bar = useTranslations("ComponentsStickySaveBar"), summaries = useSummaries(rule);
  return <div className="fixed inset-0 z-[41] flex flex-col bg-[var(--hv-header)]" data-testid="rule-editor" data-phone-rule="">
    <PhoneDetailHeader title={title} subtitle={state} backLabel={t("back")} onBack={leave.onBack} action={
      <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")} data-rule-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">{menu.map((item) => <DropdownMenuItem key={item.id} className="min-h-11" data-testid={`rule-menu-${item.id}`} onSelect={item.onSelect}>{item.label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>} />
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[26px] bg-background">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pt-4 pb-4" role="region" aria-label={title} tabIndex={0}>
        {notice}
        {activity ?? <>
          <Card className="gap-0 overflow-hidden p-0 shadow-soft">
            {parts.map((part) => { const missing = showIssues ? issues[part.id].length : 0; return <button key={part.id} type="button" onClick={() => onPart(part.id)} data-rule-row={part.id} data-state={missing ? "attention" : "done"}
              className="flex min-h-16 w-full items-center gap-3 border-b border-border px-4 py-3 text-start outline-none last:border-b-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
              <AppTile app={{ icon: part.icon, tone: part.tone }} className="size-10 rounded-xl" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{t(part.label)}</span><span className="block truncate text-[13px] text-muted-foreground">{summaries[part.id]}</span>
                {missing > 0 && <span className="mt-1 inline-block rounded-md bg-warning-tint px-1.5 py-0.5 text-xs font-medium text-warning">{t("toFix", { count: missing })}</span>}</span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </button>; })}
          </Card>
          <TryIt rule={rule} onOpen={onTry} />
        </>}
      </div>
      {main && !activity && <div className="shrink-0 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {main.note && <p className="pb-2 text-center text-xs text-muted-foreground">{main.note}</p>}
        <Button type="button" variant={main.outline ? "outline" : "default"} data-accent-action={main.outline ? undefined : ""} data-round="" data-testid={main.testId}
          className="min-h-12 w-full rounded-full text-[15px] font-semibold aria-disabled:opacity-60" aria-disabled={main.disabled || main.busy || undefined} onClick={() => { if (!main.busy) main.onPress(); }}>
          {main.busy && <Spinner />}{main.label}</Button>
      </div>}
    </div>
    <ConfirmDialog tone="neutral" open={leave.open} onOpenChange={leave.setOpen} title={bar("leaveTitle")} description={bar("leaveBody")} cancelLabel={bar("stay")} confirmLabel={bar("leave")} onConfirm={leave.confirm} />
  </div>;
}
