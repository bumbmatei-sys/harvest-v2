/** Harvest-owned: sender set-up without leaving the email: the Sender page's own screen in a drawer, with the same verification steps. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { SenderSetup, type ClickSettingsData, type SenderSetupData } from "@/components/newsletter/sender-setup";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";

function Loaded({ tenantId }: { tenantId: string }) {
  const request = useRequest();
  const [data, setData] = useState<{ setup: SenderSetupData; clicks: ClickSettingsData } | null>(null), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const base = `/api/workspaces/${tenantId}/newsletter`;
    void Promise.all([request<SenderSetupData>(`${base}/sender-setup`, { method: "GET" }), request<ClickSettingsData>(`${base}/settings`, { method: "GET" })]).then(([setup, clicks]) => {
      if (!live) return;
      if (setup.ok && clicks.ok) setData({ setup: setup.data, clicks: clicks.data });
      // Someone who may not set up senders gets the server's own refusal.
      else setError(!setup.ok ? setup.error : clicks.ok ? "" : clicks.error);
    });
    return () => { live = false; };
  }, [request, tenantId]);
  if (error) return <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>;
  return data ? <SenderSetup tenantId={tenantId} initial={data.setup} clickSettings={data.clicks} embedded /> : <div className="flex justify-center py-10"><Spinner /></div>;
}

export function SenderDrawer({ tenantId, open, onClose }: { tenantId: string; open: boolean; onClose: () => void }) {
  const t = useTranslations("NewsletterSender"), app = useTranslations("ComponentsAppShell");
  return <PhoneSheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <PhoneSheetContent title={t("pageTitle")} closeLabel={app("phoneBack")} className="h-[88dvh] overflow-y-auto lg:!max-w-3xl" data-sender-drawer="">
      {open && <Loaded tenantId={tenantId} />}
    </PhoneSheetContent>
  </PhoneSheet>;
}
