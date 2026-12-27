"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, Mail, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCrmRequest } from "@/components/crm/request";
import { templateCover } from "@/components/crm/forms/template-icons";
import { Illustration } from "@/components/illustration/illustration";
import type { Destination } from "@/components/crm/forms/form-settings";
import { NewSignupFormDialog, type SignupListChoice } from "@/components/newsletter/new-signup-form";
import { isTemplateId, templateIds, type TemplateId } from "@/lib/crm-forms";

/** Template picker that creates the draft immediately (defaulting submissions to People; changeable in Settings) and opens the editor.
 *  Also exposes the Newsletter sign-up template, reusing the existing signup-form dialog and list picker. */
export function FormNew({ tenantId, template: initial }: { tenantId: string; destinations?: Destination[]; template: string | null }) {
  const t = useTranslations("CrmForms.new"), tt = useTranslations("CrmForms.templates"), tn = useTranslations("NewsletterForms"), router = useRouter(), request = useCrmRequest();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [signupOpen, setSignupOpen] = useState(false);
  const [lists, setLists] = useState<SignupListChoice[]>([]);
  const startedRef = useRef(false);
  const back = `/workspaces/${tenantId}/crm/forms`;

  async function create(template: TemplateId | "scratch") {
    if (busy) return;
    setBusy(template); setError("");
    const body = { template: template === "scratch" ? null : template, destination: { type: "people" } };
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/crm/forms`, { method: "POST", body });
    if (!result.ok) { setError(result.error); setBusy(null); return; }
    router.replace(`${back}/${result.data.id}`);
  }

  useEffect(() => {
    if (startedRef.current || !initial) return;
    if (initial !== "scratch" && !isTemplateId(initial)) return;
    startedRef.current = true;
    let cancelled = false;
    void (async () => {
      const body = { template: initial === "scratch" ? null : initial, destination: { type: "people" } };
      const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/crm/forms`, { method: "POST", body });
      if (cancelled) return;
      if (!result.ok) { setError(result.error); return; }
      router.replace(`${back}/${result.data.id}`);
    })();
    return () => { cancelled = true; };
  }, [back, initial, request, router, tenantId]);

  async function openNewsletterTemplate() {
    setError("");
    const result = await request<{ items?: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/newsletter/lists?limit=100`, { method: "GET" });
    if (!result.ok) { setError(result.error); return; }
    setLists((result.data.items ?? []).map((item) => ({ id: item.id, name: item.name })));
    setSignupOpen(true);
  }

  return <div className="relative mx-auto w-full max-w-5xl space-y-8 py-6 phone-page:space-y-5 phone-page:py-0" data-form-new>
    <Button asChild variant="ghost" size="icon" className="absolute end-0 top-0 size-11 phone-page:hidden"><Link href={back} aria-label={t("close")}><X aria-hidden="true" /></Link></Button>
    <section className="space-y-6" aria-labelledby="new-template-title">
      <h1 id="new-template-title" className="text-center text-2xl font-semibold tracking-tight">{t("chooseTemplate")}</h1>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 phone-page:gap-3">
        <li>
          <Card className="h-full p-0 transition-colors hover:bg-accent/40 focus-within:ring-[3px] focus-within:ring-ring/50">
            <button type="button" disabled={busy !== null} onClick={() => void openNewsletterTemplate()} data-template="newsletter" className="flex min-h-32 w-full flex-col items-start gap-3 rounded-xl p-5 text-left outline-none disabled:opacity-60 phone-page:min-h-16 phone-page:flex-row phone-page:items-center phone-page:p-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary" aria-hidden="true"><Mail className="size-6" /></span>
              <span className="space-y-1"><span className="block font-semibold">{tn("new.title")}</span><span className="block text-sm text-muted-foreground">{tn("new.lists")}</span></span>
            </button>
          </Card>
        </li>
        {[...templateIds, "scratch" as const].map((id) => <li key={id}>
          <Card className="h-full p-0 transition-colors hover:bg-accent/40 focus-within:ring-[3px] focus-within:ring-ring/50">
            <button type="button" disabled={busy !== null} onClick={() => void create(id)} data-template={id} className="flex min-h-32 w-full flex-col items-start gap-3 rounded-xl p-5 text-left outline-none disabled:opacity-60 phone-page:min-h-16 phone-page:flex-row phone-page:items-center phone-page:p-4">
              {busy === id ? <span className="grid size-12 shrink-0 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" /></span> : <Illustration name={templateCover[id]} size="sm" />}
              <span className="space-y-1"><span className="block font-semibold">{id === "scratch" ? t("scratch") : tt(`${id}.name`)}</span>{id !== "scratch" && <span className="block text-sm text-muted-foreground">{tt(`${id}.description`)}</span>}</span></button></Card></li>)}
      </ul>
    </section>
    <NewSignupFormDialog tenantId={tenantId} lists={lists} open={signupOpen} onOpenChange={setSignupOpen} onCreated={(id) => router.replace(`/workspaces/${tenantId}/newsletter/forms/${id}`)} />
  </div>;
}
