/** Derived from Shadcn UI Kit item newsletter2 (premium), registry retrieved 2026-11-28, approved 2026-11-27 (Account and newsletter screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useRef, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { MailIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { FormCover, PublicForm } from "@/components/forms/public-form";
import { useFormSender } from "@/components/forms/use-form-sender";
import { useSignupTitle } from "@/components/newsletter/use-signup-title";
import type { FormAnswers, FormDefinition } from "@/lib/crm-forms";

type Manifest = {
  title: string; description: string; cover: FormDefinition["cover"]; logoUrl: string; endTitle: string; endBody: string; ministryName: string | null;
  blocks: Pick<FormDefinition["blocks"][number], "id" | "type" | "label" | "required" | "options" | "text">[]; settings: Omit<FormDefinition["settings"], "ownerId" | "labels" | "landing">;
  newsletter?: { wordingVersion: string; consentText: string; fixedNotice: string }; proof: string; opened?: string;
};

/**
 * The public sign-up page: the published form from the hosted forms server, then a plain post. Nothing is stored in the browser. Laid out as the kit's
 * newsletter section: the title and description beside the form box (stacked on phones); the embed drops the section's outer spacing.
 */
export function HostedSignup({ slug, embed = false, endpoint = `/api/f/${encodeURIComponent(slug)}` }: { slug: string; embed?: boolean; /** A public ministry page signs up under its own address. */ endpoint?: string }) {
  const t = useTranslations("NewsletterForms.hosted"), closed = useTranslations("HostedForm"), signupTitle = useSignupTitle();
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "busy" | "paused">("loading"), [manifest, setManifest] = useState<Manifest | null>(null);
  const opened = useRef<string | undefined>(undefined);
  const load = useCallback(async () => {
    const response = await fetch(endpoint, { headers: { Accept: "application/json", ...(opened.current ? { "x-form-opened": opened.current } : {}) } });
    if (response.status === 429) return "busy" as const;
    if (!response.ok && (await response.json().catch(() => null) as { error?: string } | null)?.error === "closed") return "paused" as const;
    const data = response.ok ? await response.json() as Manifest : null;
    opened.current = data?.opened ?? opened.current;
    return data?.newsletter ? data : null;
  }, [endpoint]);
  useEffect(() => {
    let live = true;
    load().then((result) => {
      if (!live) return;
      if (result === "busy" || result === "paused") setState(result);
      else if (!result) setState("unavailable");
      else { setManifest(result); setState("ready"); }
    }).catch(() => { if (live) setState("unavailable"); });
    return () => { live = false; };
  }, [load]);

  const send = useFormSender<Manifest>(slug, useCallback(async () => await load() ?? "unavailable" as const, [load]), setManifest, endpoint);
  const submit = useCallback(async (answers: FormAnswers) => {
    if (!manifest) return;
    try { await send(manifest, answers); } catch (error) { if (error instanceof Error && error.message === "paused") { setState("paused"); return; } throw error; }
    const target = manifest.settings.redirectUrl;
    if (target) window.location.assign(target);
  }, [manifest, send]);

  const plain = cn("mx-auto w-full max-w-2xl", !embed && "px-4 py-8 sm:py-12");
  if (state === "loading") return <p role="status" className={cn(plain, "text-sm text-muted-foreground")}>{t("loading")}</p>;
  if (state !== "ready" || !manifest) return <div role="status" className={cn(plain, "space-y-2")} data-signup-unavailable><h1 className="text-2xl font-semibold tracking-tight">{state === "busy" ? t("busyTitle") : state === "paused" ? closed("pausedTitle") : t("unavailableTitle")}</h1></div>;
  const definition: FormDefinition = {
    kind: "crm-form-v1", revision: 1, updatedAt: "", title: manifest.title, description: manifest.description, cover: manifest.cover, logoUrl: manifest.logoUrl, destination: null,
    endTitle: manifest.endTitle, endBody: manifest.endBody, blocks: manifest.blocks.map((block) => ({ ...block, mapTo: null })),
    settings: { ownerId: null, labels: [], landing: "build", ...manifest.settings }, newsletter: { listIds: [], ...manifest.newsletter! },
  };
  return (
    <section className={cn("w-full", !embed && "px-4 py-14 lg:py-24")}>
      <Card className="bg-muted/50 mx-auto max-w-4xl">
        <CardContent className="grid gap-10 md:grid-cols-2 md:items-center md:gap-12 md:p-4">
          <div className="space-y-6">
            <FormCover cover={manifest.cover} className="sm:h-28" />
            <div className="space-y-3">
              {manifest.logoUrl ? <img src={manifest.logoUrl} alt="" className="size-16 rounded-xl border object-cover" />
                : <Badge variant="outline">
                  <MailIcon aria-hidden="true" />
                  {t("badge")}
                </Badge>}
              <h1 className="text-2xl leading-tight font-bold text-balance md:text-3xl">
                {embed ? signupTitle(manifest.title, manifest.ministryName, true) : manifest.title}
              </h1>
              {manifest.description && <p className="text-muted-foreground text-balance whitespace-pre-line">
                {manifest.description}
              </p>}
            </div>
          </div>

          <PublicForm form={definition} ministryName={manifest.ministryName} idPrefix="signup" preview={false} onSubmit={submit}
            header={false} frameClassName="flex flex-col gap-4 rounded-2xl border p-6" />
        </CardContent>
      </Card>
    </section>
  );
}
