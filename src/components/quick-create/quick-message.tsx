"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { chatBody } from "@/lib/chat";
import type { DmFailure, DmPerson } from "@/lib/dm-view";
import { failureKey, startDirectMessage, useRetryId } from "@/components/communities/chat/dm-api";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import UserAvatar from "@/components/user-avatar";
import { QuickField, QuickSheet } from "./quick-form";

/**
 * New message (navigation reference `form()`): a private message to a member of one of the viewer's communities, through the communities' own direct messages
 * (`dms/people` for the search, `dms` to send). It is an in-app message: nothing leaves Harvest, and the server decides each send (a refusal reads the same for every reason).
 */
export function QuickMessage({ communities, ministryName, personal = false, onClose }: { communities: readonly { slug: string; name: string }[]; ministryName?: string; /** The personal app's sheet says whose message it is. */ personal?: boolean; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), dm = useTranslations("CommunityDm");
  const [retryId, clearRetry] = useRetryId();
  const [slug, setSlug] = useState(communities[0]?.slug ?? ""), [query, setQuery] = useState(""), [people, setPeople] = useState<DmPerson[] | null>(null), [searchFailed, setSearchFailed] = useState(false);
  const [selected, setSelected] = useState<DmPerson>(), [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/communities/${slug}/chat/dms/people?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) { setSearchFailed(true); setPeople([]); return; }
        setSearchFailed(false); setPeople(((await response.json()) as { items: DmPerson[] }).items);
      } catch { if (!controller.signal.aborted) { setSearchFailed(true); setPeople([]); } }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [slug, query]);
  async function submit(form: FormData) {
    const text = String(form.get("text") ?? "").trim();
    if (!selected) { setError(dm("selectPerson")); return; }
    if (!chatBody.safeParse(text).success) { setError(t("messageEmpty")); return; }
    setBusy(true); setError("");
    const result = await startDirectMessage(slug, selected.id, text, retryId(`${selected.id}:${text}`));
    setBusy(false);
    if (!result.ok) { setError(dm(failureKey[result.failure as DmFailure])); return; }
    clearRetry(); setSent(selected.name);
  }
  if (sent) return <QuickSheet formId="message-done" title={t("messageTitle")} submitLabel={t("done")} busyLabel={t("done")} busy={false} error="" onClose={onClose} onSubmit={onClose}>
    <p role="status" className="text-[15px] font-medium">{t("messageSent", { name: sent })}</p>
  </QuickSheet>;
  return <QuickSheet formId="message" context={ministryName && t("messageContext", { name: ministryName })} title={t("messageTitle")} submitLabel={dm("send")} busyLabel={dm("send")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    {personal && <p className="text-muted-foreground text-xs">{t("personalMessage")}</p>}
    {communities.length > 1 && <QuickField id="qm-community" label={t("community")}>
      <NativeSelect id="qm-community" value={slug} className="w-full" onChange={(event) => { setSlug(event.target.value); setSelected(undefined); setPeople(null); setQuery(""); }}>
        {communities.map((community) => <NativeSelectOption key={community.slug} value={community.slug}>{community.name}</NativeSelectOption>)}
      </NativeSelect>
    </QuickField>}
    <QuickField id="qm-to" label={t("to")}>
      <div className="relative"><Search className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2" aria-hidden="true" />
        <Input id="qm-to" type="search" value={query} onChange={(event) => { setQuery(event.target.value); setSelected(undefined); }} placeholder={dm("searchPeople")} autoComplete="off" className="ps-9" /></div>
      <div role="group" aria-label={dm("people")} aria-busy={people === null} className="mt-1 max-h-44 overflow-y-auto">
        {people === null ? <p role="status" className="text-muted-foreground py-3 text-center text-sm">{dm("loading")}</p>
          : searchFailed ? <p role="alert" className="text-muted-foreground py-3 text-center text-sm">{dm("searchFailed")}</p>
          : people.length === 0 ? <p className="text-muted-foreground py-3 text-center text-sm">{dm("noPeople")}</p>
          : people.map((person) => <button key={person.id} type="button" aria-pressed={selected?.id === person.id} onClick={() => { setSelected(person); setError(""); }}
            className={cn("hover:bg-muted flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-start", selected?.id === person.id && "bg-muted")}>
            <UserAvatar className="size-8" name={person.name} /><span className="min-w-0 flex-1 truncate text-sm font-medium">{person.name}</span>
            {selected?.id === person.id && <Check className="size-4 shrink-0" aria-hidden="true" />}
          </button>)}
      </div>
    </QuickField>
    <QuickField id="qm-text" label={t("message")}><Textarea id="qm-text" name="text" rows={4} maxLength={2000} required className="min-h-24 resize-none text-base" /></QuickField>
    <p className="text-muted-foreground text-xs">{t("messageNote")}</p>
  </QuickSheet>;
}
