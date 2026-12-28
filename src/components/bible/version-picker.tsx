/** Derived from Shadcn UI Kit item command1 (free), registry retrieved 2026-12-12, approved 2026-12-12 (Bible reader, approved 12 Dec with founder changes). Local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Globe } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from "@/components/ui/command";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { useBibleClient } from "@/lib/bible/client";
import { BibleListLoading, BibleLoadError } from "./load-error";
import { DEFAULT_CHAPTER, parseChapterKey, readerHref } from "@/lib/bible/reference";
import type { BibleLanguageGroup } from "@/lib/bible/types";
import { commandList, containsFilter } from "./book-picker";
import { goUp } from "@/lib/go-up";

function useVersions() {
  const client = useBibleClient(), [groups, setGroups] = useState<readonly BibleLanguageGroup[] | null>(null);
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void client.listVersions().then((items) => { if (live) { setFailed(false); setGroups(items); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [client, attempt]);
  return { groups, failed, retry: () => { setFailed(false); setAttempt((value) => value + 1); } };
}
const keep = (params: URLSearchParams, extra: Record<string, string>) => {
  const next = new URLSearchParams();
  for (const key of ["v", "ref"]) { const value = params.get(key); if (value) next.set(key, value); }
  for (const [key, value] of Object.entries(extra)) next.set(key, value);
  return next.toString();
};

/**
 * Versions (founder, 12 Dec 2026; layout from the reference): a Language row that opens the languages, then the language's versions as the kit's
 * command list, each the short name in bold over the full name, a check on the one being read. No download or audio badges. Choosing a version
 * saves it and returns to the same chapter.
 */
export function VersionPicker() {
  const t = useTranslations("Bible"), client = useBibleClient(), router = useRouter(), params = useSearchParams(), { groups, failed, retry } = useVersions();
  const current = params.get("v") ?? "KJV", ref = parseChapterKey(params.get("ref")) ?? DEFAULT_CHAPTER;
  const group = groups?.find((item) => item.code === params.get("lang")) ?? groups?.find((item) => item.versions.some((version) => version.code === current)) ?? groups?.[0];
  async function choose(code: string) {
    // The address carries the version, so a device that will not keep it still opens it.
    await client.personal.saveSettings({ version: code }).catch(() => undefined);
    router.push(readerHref(code, ref));
  }
  return <div className="mx-auto w-full max-w-2xl" data-version-picker="">
    <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden"><PhoneDetailHeader title={t("versions")} backLabel={t("back")} onBack={() => goUp(router, readerHref(current, ref))} /></div>
    <h1 className="max-lg:sr-only mb-6 text-page-title font-semibold tracking-tight">{t("versions")}</h1>
    <Link href={`/bible/versions/languages?${keep(params, { lang: group?.code ?? "en" })}`} prefetch={false} data-language-row=""
      className="flex min-h-14 items-center gap-3 rounded-full border bg-card px-5 shadow-soft outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <Globe aria-hidden="true" className="size-5 text-muted-foreground" />
      <span className="font-medium">{t("language")}</span>
      <span className="ms-auto text-sm text-muted-foreground">{group?.localName ?? ""}</span>
      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
    </Link>
    {failed ? <BibleLoadError onRetry={retry} /> : !groups ? <BibleListLoading /> : <Command className={`${commandList} mt-4`} filter={containsFilter} loop>
      <CommandInput className="h-11" placeholder={t("searchVersions")} aria-label={t("searchVersions")} />
      <CommandList className="max-h-none pb-6">
        <CommandEmpty>{t("noVersions")}</CommandEmpty>
        <CommandGroup heading={group?.localName}>
          {(group?.versions ?? []).map((version) => <CommandItem key={version.code} value={`${version.code} ${version.name}`} className="min-h-16 gap-3 py-2.5" onSelect={() => void choose(version.code)}
            data-version={version.code} aria-current={version.code === current ? "true" : undefined}>
            <span className="flex min-w-0 flex-col">
              <span className="text-base font-bold">{version.code}</span>
              <span className="truncate text-sm text-muted-foreground">{version.name}</span>
            </span>
            {version.code === current && <Check aria-hidden="true" className="ms-auto" />}
          </CommandItem>)}
        </CommandGroup>
      </CommandList>
    </Command>}
  </div>;
}

/** Select a language (reference layout): Suggested and All tabs, each the kit's command list; a row is the language's own name and its name in English. */
export function LanguagePicker() {
  const t = useTranslations("Bible"), router = useRouter(), params = useSearchParams(), { groups, failed, retry } = useVersions();
  const browser = typeof navigator === "undefined" ? [] : navigator.languages.map((code) => code.split("-")[0]);
  const suggested = (groups ?? []).filter((group) => group.code === params.get("lang") || browser.includes(group.code));
  const list = (items: readonly BibleLanguageGroup[], id: string) => <Command className={commandList} filter={containsFilter} loop>
    <CommandInput className="h-11" placeholder={t("searchLanguages")} aria-label={t("searchLanguages")} />
    <CommandList className="max-h-none pb-6">
      <CommandEmpty>{t("noLanguages")}</CommandEmpty>
      <CommandGroup>
        {items.map((group) => <CommandItem key={`${id}-${group.code}`} value={`${group.name} ${group.localName}`} className="min-h-12 gap-3" data-language={group.code}
          onSelect={() => router.push(`/bible/versions?${keep(params, { lang: group.code })}`)}>
          <span className="font-medium">{t("languageCount", { name: group.name, count: group.versions.length })}</span>
          <span className="ms-auto text-sm text-muted-foreground">{group.localName}</span>
        </CommandItem>)}
      </CommandGroup>
    </CommandList>
  </Command>;
  const backParams = keep(params, {});
  const backHref = backParams ? `/bible/versions?${backParams}` : "/bible/versions";
  return <div className="mx-auto w-full max-w-2xl" data-language-picker="">
    <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden"><PhoneDetailHeader title={t("selectLanguage")} backLabel={t("back")} onBack={() => goUp(router, backHref)} /></div>
    <h1 className="max-lg:sr-only mb-6 text-page-title font-semibold tracking-tight">{t("selectLanguage")}</h1>
    {failed ? <BibleLoadError onRetry={retry} /> : !groups ? <BibleListLoading /> : <Tabs defaultValue="suggested">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="suggested">{t("suggested")}</TabsTrigger>
        <TabsTrigger value="all">{t("all")}</TabsTrigger>
      </TabsList>
      <TabsContent value="suggested">{list(suggested.length ? suggested : groups ?? [], "suggested")}</TabsContent>
      <TabsContent value="all">{list(groups ?? [], "all")}</TabsContent>
    </Tabs>}
  </div>;
}
