/**
 * Harvest-owned: a published form as a visitor meets it, on the shared PublicForm, after docs/design/reference/form-page. Loading, the form, thank you,
 * and one "not open" screen for every reason. Newsletter forms are the same screens. Nothing is stored in the browser. No new kit code.
 */
"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { PublicForm } from "@/components/forms/public-form";
import { FormArt } from "@/components/forms/form-art";
import { VisitorFrame } from "@/components/forms/visitor-frame";
import { useFormSender } from "@/components/forms/use-form-sender";
import { useSignupTitle } from "@/components/newsletter/use-signup-title";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { recall, type FormAnswers, type FormDefinition } from "@/lib/crm-forms";
import { initialsOf } from "@/lib/public-ministry";
import { FORM_ART } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

export type Manifest = {
  title: string; description: string; cover: FormDefinition["cover"]; logoUrl: string; endTitle: string; endBody: string; ministryName: string | null;
  nameField: string | null; ownEnd: { title: boolean; body: boolean };
  ministry: { handle: string; kind: string | null; city: string | null; logo: boolean } | null;
  opened?: string; blocks: Pick<FormDefinition["blocks"][number], "id" | "type" | "label" | "required" | "options" | "text">[]; settings: Omit<FormDefinition["settings"], "ownerId" | "labels" | "landing">;
  newsletter?: { wordingVersion: string; consentText: string; fixedNotice: string }; proof: string;
};
const address = (slug: string) => `/api/f/${encodeURIComponent(slug)}`;
const kinds: Record<string, "kindChurch" | "kindMinistry" | "kindMissionary"> = { church: "kindChurch", ministry_nonprofit: "kindMinistry", evangelist_missionary: "kindMissionary" };
export const mainButton = "h-13 w-full rounded-full text-base font-semibold";

export function Logo({ src, name, className }: { src: string; name: string; className: string }) {
  return src ? <img src={src} alt="" className={cn("rounded-full object-cover", className)} />
    : <span aria-hidden="true" className={cn("grid place-items-center rounded-full font-semibold", className)} style={{ background: FORM_ART.logo, color: FORM_ART.tick }}>{initialsOf(name)}</span>;
}
export const logoOf = (manifest: Manifest) => ({ src: manifest.ministry?.logo ? `/@${encodeURIComponent(manifest.ministry.handle)}/photo` : manifest.logoUrl, name: manifest.ministryName ?? manifest.title });

/** The end text a new form is given. A visitor of such a form reads "<Ministry> has your answers." instead. */
export function useDefaultEnd() { return useTranslations("CrmForms.defaults")("endBody"); }

/**
 * The form screen itself: cover, logo, ministry, title and the questions in the shared form look. The visitor's page and the editor's preview are
 * both this, so what the ministry sees is what a visitor gets. The page follows the device and draws its own background, so the form's theme and
 * background choices are not applied.
 */
export function VisitorForm({ form, ministryName, logoUrl, idPrefix, preview, embedded, onSubmit }: {
  form: FormDefinition; ministryName: string | null; logoUrl: string; idPrefix: string; preview: boolean; embedded?: boolean; onSubmit?: (answers: FormAnswers) => void | Promise<void>;
}) {
  const t = useTranslations("HostedForm");
  // The preview's end says what a visitor reads where the ministry wrote nothing of its own.
  const end = useDefaultEnd(), ownBody = form.endBody !== end;
  const signupTitle = useSignupTitle();
  const title = signupTitle(recall(form.title, form, {}), ministryName, Boolean(form.newsletter));
  const shown: FormDefinition = { ...form, endBody: preview && !ownBody ? (ministryName ? t("hasAnswers", { ministry: ministryName }) : t("weHaveAnswers")) : form.endBody,
    settings: { ...form.settings, theme: "light", background: "plain" } };
  return <VisitorFrame screen="form" cover={form.cover} embedded={embedded} over={<Logo src={logoUrl} name={ministryName ?? form.title} className={cn("size-20 text-lg ring-4 ring-background", !embedded && "sm:ring-card")} />}>
    <div className="flex flex-col gap-5" data-hosted-form="">
      <header className="flex flex-col items-center gap-2 text-center">
        {/* The editor shows this inside the app, whose phone rule hides page titles: these are the form's own. */}
        {/* A title that already says whose it is does not need the name over it as well. */}
        {ministryName && !title.includes(ministryName) && <p data-phone-keep="" className="text-sm font-medium text-muted-foreground">{ministryName}</p>}
        <h1 data-phone-keep="" className="text-2xl font-bold tracking-tight text-balance break-words">{title}</h1>
        {form.description && <p className="text-sm whitespace-pre-line text-muted-foreground">{recall(form.description, form, {})}</p>}
      </header>
      {/* The shared form look; the ministry's own button colour, where it chose one, stays. */}
      <div data-form-look="" {...(form.settings.buttonColor === "primary" ? {} : { "data-accent-action": "" })}>
        <PublicForm form={shown} ministryName={ministryName} idPrefix={idPrefix} preview={preview} onSubmit={onSubmit} header={false} frameClassName="flex flex-col gap-4" />
      </div>
    </div>
  </VisitorFrame>;
}

/** The heading of a finished screen takes focus, so a screen reader says it. */
export function Heading({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return <h1 ref={ref} tabIndex={-1} className="text-[30px] leading-[1.15] font-bold tracking-tight text-balance break-words outline-none sm:text-[32px]">{children}</h1>;
}
export const Line = ({ children }: { children: string }) => <p className="mx-auto mt-2.5 max-w-xs text-[17px] leading-normal whitespace-pre-line text-balance text-muted-foreground">{children}</p>;

function Closed({ busy, paused }: { busy: boolean; /** Closed for now (Free plan): nothing to ask for, nothing to retry. */ paused: boolean }) {
  const t = useTranslations("HostedForm");
  return <VisitorFrame screen="closed" variant="dusk" over={<FormArt kind="closed" />}>
    <div role="status" data-form-unavailable="" className="text-center">
      {paused ? <Heading>{t("pausedTitle")}</Heading> : <><Heading>{t("closedTitle")}</Heading><Line>{t(busy ? "busy" : "closedLine")}</Line>
      <Button type="button" className={cn(mainButton, "mt-7.5 bg-foreground text-background hover:bg-foreground/90")} onClick={() => window.location.reload()}>{t("retry")}</Button></>}
    </div>
  </VisitorFrame>;
}

function Thanks({ manifest, definition, answers, onAgain }: { manifest: Manifest; definition: FormDefinition; answers: FormAnswers; onAgain: () => void }) {
  const t = useTranslations("HostedForm");
  const given = manifest.nameField ? answers[manifest.nameField] : "", first = typeof given === "string" ? given.trim().split(/\s+/)[0] : "";
  const title = manifest.ownEnd.title ? recall(manifest.endTitle, definition, answers) : first ? t("thanksNamed", { name: first }) : t("thanks");
  const line = manifest.ownEnd.body ? recall(manifest.endBody, definition, answers) : manifest.ministryName ? t("hasAnswers", { ministry: manifest.ministryName }) : t("weHaveAnswers");
  const page = manifest.ministry, kind = page?.kind && kinds[page.kind] ? t(kinds[page.kind]) : null;
  const sub = kind && page?.city ? t("kindIn", { kind, city: page.city }) : kind;
  return <VisitorFrame screen="thanks" variant="sea" cover={manifest.cover} over={<FormArt kind="thanks" />}>
    <div role="status" data-form-done="" className="text-center">
      <Heading>{title}</Heading>{line && <Line>{line}</Line>}
      {manifest.ministryName && <div className="mt-6.5 flex items-center gap-3.5 rounded-[22px] bg-card px-4 py-3.5 text-left shadow-soft sm:bg-muted sm:shadow-none" data-form-ministry="">
        <Logo {...logoOf(manifest)} className="size-12 shrink-0 text-base" />
        <span className="min-w-0"><span className="block break-words text-base font-semibold">{manifest.ministryName}</span>{sub && <span className="block text-sm text-muted-foreground">{sub}</span>}</span>
      </div>}
      {page && <Button asChild className={cn(mainButton, "mt-4 bg-foreground text-background hover:bg-foreground/90")}><a href={`/@${encodeURIComponent(page.handle)}`}>{t("visit")}</a></Button>}
      {/* The ministry's own "submit another response" switch. */}
      {manifest.settings.showResubmit && <Button type="button" variant="ghost" onClick={onAgain}
        className={cn(page ? "mt-2.5 h-13 w-full rounded-full border border-foreground/20 bg-foreground/8 text-base font-semibold sm:h-11 sm:border-transparent sm:bg-transparent" : cn(mainButton, "mt-4 bg-foreground text-background hover:bg-foreground/90 hover:text-background"))}>{t("again")}</Button>}
    </div>
  </VisitorFrame>;
}

/** Grey bars in the shape of the form, while it is fetched. */
function Loading() {
  const t = useTranslations("HostedForm");
  return <VisitorFrame screen="form" over={<Skeleton className="size-20 rounded-full" />}>
    <div role="status" aria-label={t("loading")} className="flex flex-col items-center gap-3">
      <Skeleton className="h-4 w-40" /><Skeleton className="h-7 w-52" />
      {[0, 1, 2].map((at) => <div key={at} className="mt-3 w-full space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-12 w-full rounded-xl" /></div>)}
    </div>
  </VisitorFrame>;
}

export function HostedForm({ slug }: { slug: string }) {
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "busy" | "paused">("loading"), [manifest, setManifest] = useState<Manifest | null>(null);
  const [sent, setSent] = useState<FormAnswers | null>(null);
  const opened = useRef<string | undefined>(undefined);
  const load = useCallback(async () => {
    const response = await fetch(address(slug), { headers: { Accept: "application/json", ...(opened.current ? { "x-form-opened": opened.current } : {}) } });
    if (response.status === 429) return "busy" as const;
    if (response.ok) { const data = await response.json() as Manifest; opened.current = data.opened; return data; }
    return (await response.json().catch(() => null) as { error?: string } | null)?.error === "closed" ? "paused" as const : "unavailable" as const;
  }, [slug]);
  useEffect(() => {
    let live = true;
    load().then((result) => {
      if (!live) return;
      if (typeof result === "string") setState(result);
      else { setManifest(result); setState("ready"); }
    }).catch(() => { if (live) setState("unavailable"); });
    return () => { live = false; };
  }, [load]);

  const send = useFormSender<Manifest>(slug, load, setManifest);
  // The page arrives without the form, so the browser tab takes its name once it is here.
  const tab = useTranslations("HostedForm"), signupTitle = useSignupTitle();
  useEffect(() => {
    if (!manifest) return;
    const named = signupTitle(manifest.title, manifest.ministryName, Boolean(manifest.newsletter));
    // A title that already names the ministry is not followed by the name again.
    document.title = manifest.ministryName && named === manifest.title ? tab("tabTitle", { form: manifest.title, ministry: manifest.ministryName }) : named;
  }, [manifest, tab, signupTitle]);

  if (state === "loading") return <Loading />;
  if (state !== "ready" || !manifest) return <Closed busy={state === "busy"} paused={state === "paused"} />;

  const definition: FormDefinition = { kind: "crm-form-v1", revision: 1, updatedAt: "", title: manifest.title, description: manifest.description, cover: manifest.cover, logoUrl: manifest.logoUrl, destination: null,
    endTitle: manifest.endTitle, endBody: manifest.endBody, blocks: manifest.blocks.map((block) => ({ ...block, mapTo: null })),
    settings: { ownerId: null, labels: [], landing: "build", ...manifest.settings },
    ...(manifest.newsletter ? { newsletter: { listIds: [], ...manifest.newsletter } } : {}) };

  async function submit(answers: FormAnswers) {
    // Closed while it was being filled in: say so; the answer was not kept.
    try { await send(manifest!, answers); } catch (error) { if (error instanceof Error && error.message === "paused") { setState("paused"); return; } throw error; }
    if (manifest!.settings.redirectUrl) window.location.assign(manifest!.settings.redirectUrl);
    else { setSent(answers); window.scrollTo(0, 0); }
  }

  if (sent) return <Thanks manifest={manifest} definition={definition} answers={sent} onAgain={() => setSent(null)} />;

  return <VisitorForm form={definition} ministryName={manifest.ministryName} logoUrl={logoOf(manifest).src} idPrefix="form" preview={false} onSubmit={submit} />;
}
