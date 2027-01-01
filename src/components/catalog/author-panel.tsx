/** Harvest-owned: who a course or product shows as its author. No kit code; installed shadcn Avatar, Button, Input and Switch. */
"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { noPhoto } from "@/components/catalog/course-page/no-photo";
import type { AuthorChoices } from "@/server/authors";
import { initials } from "@/lib/initials";

export function useItemAuthor(tenantId: string, itemId: string | null) {
  const request = useRequest(), url = itemId ? `/api/workspaces/${tenantId}/catalog/${itemId}/author` : null;
  const [data, setData] = useState<AuthorChoices | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
    void request<AuthorChoices>(url, { method: "GET" }).then((result) => { if (result.ok) setData(result.data); setFailed(!result.ok); });
  }, [request, url, attempt]);
  const retry = () => { setFailed(false); setAttempt((n) => n + 1); };
  // One request after another, so an older answer never lands on top of a newer choice.
  const queue = useRef<Promise<void>>(Promise.resolve());
  function save(change: { authorUserId?: string | null; own?: { shown?: boolean; line?: string } }, /** The line saves in the background: it never locks the switch. */ quiet = false) {
    if (!url) return;
    if (!quiet) setBusy(true);
    setError("");
    queue.current = queue.current.then(async () => {
      const result = await request<AuthorChoices>(url, { method: "PUT", body: change });
      if (result.ok) setData(result.data); else setError(result.error);
      if (!quiet) setBusy(false);
    });
  }
  return { data, error, busy, failed, retry, save };
}
export type ItemAuthor = ReturnType<typeof useItemAuthor>;

/** `image` is the person's picture address with its version, so a new picture shows at once. */
export function AuthorAvatar({ name, image }: { name: string; image: string | null }) {
  return <Avatar aria-hidden="true" className="size-10">{image && <AvatarImage src={image} alt="" />}<AvatarFallback className={noPhoto}>{initials(name)}</AvatarFallback></Avatar>;
}

export function AuthorPanel({ author, ministry, editable }: { author: ItemAuthor; ministry: string; editable: boolean }) {
  const t = useTranslations("Catalog.author");
  const { data, busy, error, failed, retry, save } = author;
  const [line, setLine] = useState<string | null>(null);
  // The line saves itself, like the switch: shortly after typing stops, or at once on leaving the field.
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  function saveLine(value: string) {
    clearTimeout(pending.current);
    if (data?.own.shown && value.trim() !== data.own.line) save({ own: { line: value.trim() } }, true);
  }
  function typed(value: string) {
    setLine(value);
    clearTimeout(pending.current);
    pending.current = setTimeout(() => saveLine(value), 800);
  }
  // The switch takes the typed line with it and stops the waiting save: "off" is the last word.
  function show(shown: boolean, value: string) {
    clearTimeout(pending.current);
    save({ own: { shown, line: value.trim() } });
  }
  if (!data) return failed
    ? <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}
      <Button type="button" variant="outline" className="min-h-11" onClick={retry}>{t("retry")}</Button></AlertDescription></Alert>
    : <p className="text-sm text-muted-foreground" role="status">{t("loading")}</p>;
  const choices = [{ userId: null as string | null, image: null as string | null, name: ministry, line: t("ministry") }, ...data.authors.map((row) => ({ userId: row.userId as string | null, image: row.image, name: row.name, line: row.line || t("author") }))];
  return <div className="flex flex-col gap-4" data-author-panel="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <ul className="overflow-hidden rounded-xl border" aria-label={t("choose")}>{choices.map((row) => <li key={row.userId ?? "ministry"} className="border-b border-[var(--hv-row-line)] last:border-b-0">
      <button type="button" aria-pressed={data.chosen === row.userId} disabled={!editable || busy} onClick={() => save({ authorUserId: row.userId })}
        className="flex min-h-14 w-full items-center gap-3 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <AuthorAvatar name={row.name} image={row.image} />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.name}</span><span className="block truncate text-xs text-muted-foreground">{row.line}</span></span>
        {data.chosen === row.userId && <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />}
      </button></li>)}</ul>
    {/* The person's own choice: nobody is shown until they switch it on themselves. */}
    {data.own.eligible && <div className="flex flex-col gap-3 rounded-xl border p-3">
      <div className="flex min-h-11 items-center gap-3"><span className="flex-1 text-sm font-medium">{t("showMe")}</span>
        <Switch aria-label={t("showMe")} checked={data.own.shown} disabled={!editable || busy || (!data.own.shown && !data.own.name.trim())} onCheckedChange={(shown) => show(shown, line ?? data.own.line)} /></div>
      <p className="text-xs text-muted-foreground">{t("showNote")}</p>
      {/* A page needs a name; the way to add one is right here. */}
      {!data.own.name.trim() && <Button asChild variant="outline" className="min-h-11"><Link href="/account/profile">{t("addName")}</Link></Button>}
      {data.own.shown && <Field><FieldLabel htmlFor="author-line">{t("line")}</FieldLabel>
        <Input id="author-line" className="min-h-11" maxLength={60} value={line ?? data.own.line} disabled={!editable} placeholder={t("linePlaceholder")} onChange={(event) => typed(event.target.value)} onBlur={(event) => saveLine(event.target.value)} /></Field>}
    </div>}
  </div>;
}
