/** Harvest-owned: a published form as a visitor fills it in, on the shared PublicForm. Nothing is stored in the browser. A newsletter form keeps its own sign-up page layout. No new kit code. */
"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FormCover, PublicForm } from "@/components/forms/public-form";
import { HostedSignup } from "@/components/newsletter/hosted-signup";
import type { FormAnswers, FormDefinition } from "@/lib/crm-forms";
import { initialsOf } from "@/lib/public-ministry";

type Manifest = {
  title: string; description: string; cover: FormDefinition["cover"]; logoUrl: string; endTitle: string; endBody: string; ministryName: string | null;
  blocks: Pick<FormDefinition["blocks"][number], "id" | "type" | "label" | "required" | "options" | "text">[]; settings: Omit<FormDefinition["settings"], "ownerId" | "labels" | "landing">;
  newsletter?: unknown; proof: string;
};
const address = (slug: string) => `/api/f/${encodeURIComponent(slug)}`;

export function HostedForm({ slug }: { slug: string }) {
  const t = useTranslations("HostedForm");
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "busy">("loading"), [manifest, setManifest] = useState<Manifest | null>(null);
  useEffect(() => {
    let live = true;
    fetch(address(slug), { headers: { Accept: "application/json" } }).then(async (response) => {
      const data = response.ok ? await response.json() as Manifest : null;
      if (!live) return;
      if (response.status === 429) setState("busy");
      else if (!data) setState("unavailable");
      else { setManifest(data); setState("ready"); }
    }).catch(() => { if (live) setState("unavailable"); });
    return () => { live = false; };
  }, [slug]);

  if (state === "loading") return <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>;
  if (state !== "ready" || !manifest) return <div role="status" data-form-unavailable=""><h1 className="text-2xl font-semibold tracking-tight">{state === "busy" ? t("busy") : t("unavailable")}</h1></div>;
  if (manifest.newsletter) return <HostedSignup slug={slug} />;

  const definition: FormDefinition = { kind: "crm-form-v1", revision: 1, updatedAt: "", title: manifest.title, description: manifest.description, cover: manifest.cover, logoUrl: manifest.logoUrl, destination: null,
    endTitle: manifest.endTitle, endBody: manifest.endBody, blocks: manifest.blocks.map((block) => ({ ...block, mapTo: null })), settings: { ownerId: null, labels: [], landing: "build", ...manifest.settings } };
  async function submit(answers: FormAnswers) {
    const response = await fetch(`${address(slug)}/submit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proof: manifest!.proof, answers }) });
    if (!response.ok) throw new Error(String(response.status));
    if (manifest!.settings.redirectUrl) window.location.assign(manifest!.settings.redirectUrl);
  }
  return <div className="flex flex-1 flex-col gap-5" data-hosted-form="">
    <header className="flex flex-col items-center gap-3 text-center">
      <FormCover cover={manifest.cover} className="sm:h-28" />
      {manifest.logoUrl ? <img src={manifest.logoUrl} alt="" className="size-16 rounded-full border object-cover" />
        : manifest.ministryName && <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-muted text-base font-semibold">{initialsOf(manifest.ministryName)}</span>}
      {manifest.ministryName && <p className="text-sm font-medium text-muted-foreground">{manifest.ministryName}</p>}
      <h1 className="text-2xl font-bold tracking-tight text-balance">{manifest.title}</h1>
      {manifest.description && <p className="text-sm whitespace-pre-line text-muted-foreground">{manifest.description}</p>}
    </header>
    <PublicForm form={definition} ministryName={manifest.ministryName} idPrefix="form" preview={false} onSubmit={submit} header={false} frameClassName="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-soft" />
    <p className="mt-auto pt-6 text-center text-xs text-muted-foreground">{t("madeWith")}</p>
  </div>;
}
