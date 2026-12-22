/** Derived from Shadcn UI Kit item dashboard-modal20 (premium), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { AtSign, Check, MessageSquare, Plus, RotateCcw, Send, Trash2, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import UserAvatar from "@/components/user-avatar";
import { PhoneDrawer } from "@/components/phone-drawer";
import type { Person } from "@/components/docs/docs-api";
import { useComments, type CommentTab } from "@/components/docs/panels/use-comments";
import { cn } from "@/lib/utils";

/**
 * Comments of the open page on a phone, full screen: the kit's line tabs (Open, Assigned to me, Resolved), its divided activity list (avatar, the
 * text, an outline status badge and the time) and its footer, here the "Add a comment" bar that opens the composer. Same data and routes as the
 * desktop panel (useComments): replies, @mentions, assigning, resolving and deleting.
 */
export function CommentsSheet({ open, onOpenChange, tenantId, docId, pageId, userId, canComment, canManage, getSelection, onJump }: {
  open: boolean; onOpenChange: (open: boolean) => void; tenantId: string; docId: string; pageId: string; userId: string; canComment: boolean; canManage: boolean;
  getSelection: () => string; onJump: (quote: string) => void;
}) {
  const t = useTranslations("Docs"), format = useFormatter(), data = useComments(tenantId, docId, pageId), { people } = data;
  const [tab, setTab] = useState<CommentTab>("open"), [composing, setComposing] = useState(false), [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [text, setText] = useState(""), [mentions, setMentions] = useState<string[]>([]), [assignee, setAssignee] = useState(""), [quote, setQuote] = useState(""), [busy, setBusy] = useState(false), [picker, setPicker] = useState(false);
  const shown = data.shown(tab, userId);
  const when = (iso: string) => format.relativeTime(new Date(iso), new Date());
  const empty = tab === "open" ? t("commentsEmptyOpen") : tab === "assigned" ? t("commentsEmptyAssigned") : t("commentsEmptyResolved");
  function start(reply: { id: string; name: string } | null) { setReplyTo(reply); setComposing(true); if (!reply && !quote) setQuote(getSelection().slice(0, 300)); }
  function stop() { setComposing(false); setReplyTo(null); setText(""); setMentions([]); setAssignee(""); setQuote(""); }
  async function send() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = await data.send({ body: text.trim(), mentions, parentId: replyTo?.id, quote, assigneeId: assignee || null });
    setBusy(false);
    if (ok) stop();
  }
  const mention = (p: Person) => { setText((v) => `${v}${v && !v.endsWith(" ") ? " " : ""}@${p.name} `); setMentions((m) => [...new Set([...m, p.userId])]); setPicker(false); };
  const footer = !canComment ? <p className="w-full text-sm text-muted-foreground">{t("commentsReadOnly")}</p>
    : !composing ? <Button type="button" variant="outline" className="min-h-11 w-full justify-start gap-2 rounded-full text-muted-foreground" onClick={() => start(null)} data-comment-add><Plus aria-hidden="true" />{t("addComment")}</Button>
    : <div className="w-full space-y-2" data-comment-composer>
      {replyTo && <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="min-w-0 flex-1 truncate">{t("replyingTo", { name: replyTo.name })}</span></p>}
      {!replyTo && quote && <p className="flex items-start gap-2 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground"><span className="min-w-0 flex-1 break-words">{t("commentingOn", { text: quote })}</span>
        <button type="button" className="flex size-11 shrink-0 items-center justify-center" aria-label={t("clearSelection")} onClick={() => setQuote("")}><X className="size-3" aria-hidden="true" /></button></p>}
      <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={replyTo ? t("replyPlaceholder") : t("commentPlaceholder")} aria-label={replyTo ? t("replyPlaceholder") : t("commentPlaceholder")} maxLength={2000} rows={2} className="min-h-16" />
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("cancel")} onClick={stop}><X aria-hidden="true" /></Button>
        <Popover open={picker} onOpenChange={setPicker}><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("mentionSomeone")}><AtSign aria-hidden="true" /></Button></PopoverTrigger>
          <PopoverContent align="start" className="max-h-60 w-56 overflow-y-auto p-1">{people.map((p) => <button key={p.userId} type="button" className="flex min-h-11 w-full items-center rounded-md px-2 text-start text-sm hover:bg-accent" onClick={() => mention(p)}>{p.name}</button>)}</PopoverContent></Popover>
        {!replyTo && <NativeSelect aria-label={t("assignTo")} className="h-11 min-w-0 flex-1 text-sm" value={assignee} onChange={(e) => setAssignee(e.target.value)}><NativeSelectOption value="">{t("assignTo")}</NativeSelectOption>{people.map((p) => <NativeSelectOption key={p.userId} value={p.userId}>{p.name}</NativeSelectOption>)}</NativeSelect>}
        <Button type="button" size="icon" className="ms-auto size-11 shrink-0 rounded-full" aria-label={t("sendComment")} disabled={!text.trim() || busy} onClick={() => void send()}><Send aria-hidden="true" /></Button>
      </div>
    </div>;
  return <PhoneDrawer open={open} onOpenChange={(o) => { if (!o) stop(); onOpenChange(o); }} title={t("comments")} size="full" busy={busy} dirty={Boolean(text.trim()) || Boolean(assignee)} footer={footer} data-docs-comments-sheet="">
    <Tabs value={tab} onValueChange={(v) => setTab(v as CommentTab)} className="px-4">
      <TabsList variant="line" className="w-full justify-start [&_[role=tab]]:min-h-11">
        <TabsTrigger value="open" aria-controls={undefined}>{t("tabOpen")}</TabsTrigger>
        <TabsTrigger value="assigned" aria-controls={undefined}>{t("tabAssigned")}</TabsTrigger>
        <TabsTrigger value="resolved" aria-controls={undefined}>{t("tabResolved")}</TabsTrigger>
      </TabsList>
    </Tabs>
    {data.error && <div className="px-4 pt-3"><Alert variant="destructive" role="alert"><AlertDescription>{data.error}</AlertDescription></Alert></div>}
    {data.loaded && shown.length === 0 ? <div className="flex flex-col items-center gap-2 px-6 py-24 text-center text-muted-foreground"><MessageSquare className="size-8" aria-hidden="true" /><p className="text-sm">{empty}</p></div>
      : <ul className="flex flex-col divide-y px-4" data-comment-threads>{shown.map((th) => <li key={th.id} className="py-3" data-thread={th.id}>
        {[th, ...th.replies].map((c, i) => <div key={c.id} className={cn("flex gap-3", i > 0 && "mt-3 ps-11")}>
          <UserAvatar name={c.authorName} className="size-8 text-xs" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {i === 0 && th.quote && <button type="button" className="block min-h-11 w-full rounded border-s-2 border-primary bg-muted px-2 py-1 text-start text-xs text-muted-foreground" onClick={() => { onOpenChange(false); onJump(th.quote!); }}>{th.quote}</button>}
            <p className="text-sm"><span className="font-medium">{c.authorName}</span> <span className="whitespace-pre-wrap break-words">{c.body}</span></p>
            <div className="flex items-center justify-between gap-2">
              {i === 0 ? <Badge variant="outline"><span aria-hidden="true" className={cn("size-1.5 rounded-full", th.status === "resolved" ? "bg-success" : "bg-warning")} />{th.status === "resolved" ? t("tabResolved") : th.assigneeName ? t("assignedTo", { name: th.assigneeName }) : t("tabOpen")}</Badge> : <span />}
              <span className="text-xs text-muted-foreground">{when(c.createdAt)}</span>
            </div>
            {(c.authorId === userId || canManage) && i > 0 && <button type="button" className="inline-flex min-h-11 w-fit items-center gap-1 text-xs text-muted-foreground hover:text-destructive" aria-label={t("deleteComment")} onClick={() => void data.remove(c.id)}><Trash2 className="size-3" aria-hidden="true" />{t("delete")}</button>}
          </div>
        </div>)}
        {canComment && <div className="mt-1 flex flex-wrap items-center gap-1 ps-11">
          <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => start({ id: th.id, name: th.authorName })}>{t("reply")}</Button>
          {th.status === "open" ? <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => void data.patch(th.id, { status: "resolved" })}><Check aria-hidden="true" />{t("resolve")}</Button>
            : <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => void data.patch(th.id, { status: "open" })}><RotateCcw aria-hidden="true" />{t("reopen")}</Button>}
          {(th.authorId === userId || canManage) && <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("deleteComment")} onClick={() => void data.remove(th.id)}><Trash2 aria-hidden="true" /></Button>}
        </div>}
      </li>)}</ul>}
  </PhoneDrawer>;
}
