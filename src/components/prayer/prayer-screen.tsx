"use client";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, HandHeart, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { ChipRow } from "@/components/discover/discover-chips";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { forgetOpenItem, stillAsked } from "@/lib/personal-calendar";
import { request } from "@/hooks/use-request";
import type { Prayer } from "@/server/personal-prayers";

type Filter = "all" | "active" | "answered";
type Row = Omit<Prayer, "answeredAt" | "createdAt"> & { answeredAt: string | null; createdAt: string };
const today = () => { const now = new Date(), pad = (n: number) => String(n).padStart(2, "0"); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; };

/**
 * Prayer (navigation reference, Personal → Prayer): a private list with today's progress, a Pray next shortcut, All, Active and Answered chips, and a sheet to read, mark
 * and edit one prayer. Only the signed-in person can read or write their prayers (`/api/account/prayers`, row-level security by user).
 */
export function PrayerScreen({ initial, open }: { initial: Row[]; /** A prayer to show at once (a link from Home, Saved or Activity). */ open?: string }) {
  const t = useTranslations("MyPrayers"), shell = useTranslations("ComponentsAppShell");
  const [rows, setRows] = useState(initial), [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(open ?? null), [form, setForm] = useState<"new" | string | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  // The person's own calendar day, known only in the browser: until then no prayer counts as prayed.
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => { if (openId === null) forgetOpenItem(); }, [openId]);
  // Back to an address that no longer asks for the prayer (it was closed): do not reopen it. Read after the router has updated the address.
  useEffect(() => { const check = () => { if (open && !stillAsked(open)) setOpenId(null); }; check(); }, [open]);
  useEffect(() => { const update = () => setDay(today()); update(); const timer = setInterval(update, 60_000); return () => clearInterval(timer); }, []);
  const active = useMemo(() => rows.filter((row) => !row.answeredAt), [rows]);
  const prayed = (row: Row) => day !== null && row.lastPrayedOn === day;
  const done = active.filter(prayed).length, next = active.find((row) => !prayed(row));
  const shown = rows.filter((row) => filter === "all" || (filter === "answered") === !!row.answeredAt);
  const current = rows.find((row) => row.id === openId) ?? null;
  const merge = (row: Row) => setRows((list) => list.some((item) => item.id === row.id) ? list.map((item) => item.id === row.id ? row : item) : [row, ...list]);
  const editing = form && form !== "new" ? rows.find((row) => row.id === form) ?? null : null;
  async function write(body: Record<string, unknown>) {
    setBusy(true); setError("");
    const result = await request<Row>("/api/account/prayers", { method: "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return null; }
    return result.data;
  }
  async function mark(row: Row, body: Record<string, unknown>) { const saved = await write({ id: row.id, version: row.version, ...body }); if (saved) merge({ ...row, ...saved, answeredAt: saved.answeredAt ? String(saved.answeredAt) : null }); }
  async function save(form: FormData) {
    const title = String(form.get("title") ?? "").trim(), body = String(form.get("body") ?? "").trim();
    const saved = editing ? await write({ action: "save", id: editing.id, version: editing.version, title, body }) : await write({ action: "create", title, body });
    if (!saved) return;
    merge({ ...(editing ?? {}), ...saved, answeredAt: saved.answeredAt ? String(saved.answeredAt) : null }); setForm(null);
    setOpenId(null);
  }
  const chips = (["all", "active", "answered"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  const tile = { icon: HandHeart, tone: "violet" as const };
  return <div className="space-y-4">
    <PhoneListHead className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
        <PhoneRoundButton label={t("newPrayer")} data-list-add {...phoneListSlot("actions")} onClick={() => { setError(""); setForm("new"); }}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </div>
      <section aria-label={t("todayTitle")} className="rounded-[17px] border border-[var(--hv-line)] bg-card p-4 shadow-soft" data-prayer-today>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">{t("todayTitle")}</h2>
          <Badge variant="secondary" className="rounded-full">{t("progress", { done, total: active.length })}</Badge>
        </div>
        <Progress className="mt-3 h-1.5 bg-[var(--hv-line)] [&>*]:bg-[var(--primary)]" value={active.length ? Math.round(100 * done / active.length) : 0} aria-label={t("todayTitle")} />
        <p className="text-muted-foreground mt-3 text-xs">{t("private")}</p>
        {active.length > 0 && (next ? <Button type="button" className="mt-3 h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90" onClick={() => setOpenId(next.id)}>{t("prayNext")}</Button>
          : <p className="mt-3 text-sm font-medium" role="status">{t("caughtUp")}</p>)}
      </section>
      <div {...phoneListSlot("chips")}><ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    {shown.length === 0 ? <EmptyState icon={HandHeart} title={t(rows.length ? "emptyFiltered" : "empty")} description={rows.length ? undefined : t("emptyDescription")} />
      : <ul aria-label={t("listTitle")} className="flex flex-col">{shown.map((row) => <ChatListRow key={row.id} active={null} onSelect={() => { setError(""); setOpenId(row.id); }}
        className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium" buttonProps={{ "data-testid": "prayer-row", "data-answered": !!row.answeredAt }}
        avatar={<AppTile app={tile} />} name={row.title}
        preview={<span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{row.body || t("noDetails")}</span>}
        trailing={row.answeredAt ? <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs">{t("answered")}</Badge>
          : prayed(row) ? <Check className="text-muted-foreground size-4" aria-label={t("prayedToday")} role="img" /> : <ChevronRight className="text-muted-foreground size-4" aria-hidden="true" />} />)}</ul>}

    <PhoneSheet open={!!current && !form} onOpenChange={(open) => { if (!open) { setOpenId(null); setError(""); } }}>
      {current && <PhoneSheetContent title={current.title} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-prayer-detail>
        <div className="flex flex-col gap-3 pb-2">
          {current.body && <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{current.body}</p>}
          <p className="text-muted-foreground text-xs">{t("private")}</p>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {!current.answeredAt && <Button type="button" disabled={busy || day === null} className="h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40"
            onClick={() => void mark(current, { action: "prayed", day: prayed(current) ? null : day })}>{prayed(current) ? t("undoPrayed") : t("prayedToday")}</Button>}
          <Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold" onClick={() => void mark(current, { action: "answered", answered: !current.answeredAt })}>{current.answeredAt ? t("returnToActive") : t("markAnswered")}</Button>
          <Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold" onClick={() => { setError(""); setForm(current.id); }}>{t("editPrayer")}</Button>
          <ConfirmDialog trigger={<Button type="button" variant="ghost" className="text-destructive h-12 w-full rounded-[13px] text-sm font-semibold">{t("deletePrayer")}</Button>}
            title={t("deleteTitle")} description={t("deleteDescription")} confirmLabel={t("deletePrayer")} cancelLabel={t("cancel")}
            onConfirm={async () => { const saved = await write({ action: "delete", id: current.id, version: current.version }); if (!saved) return error || t("deleteFailed"); setRows((list) => list.filter((row) => row.id !== current.id)); setOpenId(null); }} />
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={form !== null} onOpenChange={(open) => { if (!open && !busy) { setForm(null); setError(""); } }}>
      {form !== null && <PhoneSheetContent title={t(editing ? "editPrayer" : "newPrayerTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-prayer-form>
        <form className="flex flex-col gap-4 pt-3 pb-2 [&_input]:h-11" onSubmit={(event) => { event.preventDefault(); void save(new FormData(event.currentTarget)); }}>
          <Field className="gap-1.5"><FieldLabel htmlFor="pr-title">{t("prayerFor")}</FieldLabel><Input id="pr-title" name="title" required maxLength={200} autoComplete="off" defaultValue={editing?.title ?? ""} /></Field>
          <Field className="gap-1.5"><FieldLabel htmlFor="pr-body">{t("details")}<span className="text-muted-foreground ms-1 text-xs font-normal">{t("optional")}</span></FieldLabel><Textarea id="pr-body" name="body" maxLength={5000} className="min-h-28" defaultValue={editing?.body ?? ""} /></Field>
          <p className="text-muted-foreground text-xs">{t("onlyYou")}</p>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40">{busy ? t("saving") : t("savePrayer")}</Button>
        </form>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
