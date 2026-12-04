/** Derived from Shadcn UI Kit item drawer1 (free), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { ChevronRight, FileText, Files } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneDrawer } from "@/components/phone-drawer";
import { SharePermissions } from "@/components/docs/share-permissions";
import { SharePublic } from "@/components/docs/share-public";

export type ShareScope = "page" | "doc";
export type ShareTab = "permissions" | "public";

/** The phone Share button's drawer: Share this page or Share entire doc (founder's reference); each opens the share sheet. */
export function ShareChooser({ open, onOpenChange, onPick, pageOffered }: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (scope: ShareScope) => void; pageOffered: boolean }) {
  const t = useTranslations("Docs");
  const row = (scope: ShareScope, Icon: typeof FileText, label: string) => <button type="button" className="flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-start text-sm hover:bg-accent" onClick={() => onPick(scope)}>
    <Icon className="size-4 text-muted-foreground" aria-hidden="true" /><span className="flex-1">{label}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></button>;
  return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={t("share")} data-docs-share-chooser="">
    <div className="flex flex-col divide-y px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{pageOffered && row("page", FileText, t("shareThisPage"))}{row("doc", Files, t("shareEntireDoc"))}</div>
  </PhoneDrawer>;
}

/** The share sheet, full height: Done in the corner and two tabs, Permissions (members and roles) and Public (publish on the web; the doc's public link). */
export function ShareSheet({ open, onOpenChange, scope, tab, onTab, tenantId, docId, pageId, origin, ownerName, onChanged }: {
  open: boolean; onOpenChange: (open: boolean) => void; scope: ShareScope; tab: ShareTab; onTab: (tab: ShareTab) => void; tenantId: string; docId: string; pageId: string; origin: string; ownerName: string; onChanged: () => void;
}) {
  const t = useTranslations("Docs");
  return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={t("share")} size="full" trailing={<Button type="button" variant="ghost" className="min-h-11 px-2 font-semibold" onClick={() => onOpenChange(false)}>{t("done")}</Button>} data-docs-share-sheet="">
    <Tabs value={tab} onValueChange={(v) => onTab(v as ShareTab)}>
      <TabsList variant="line" className="grid w-full grid-cols-2 border-b [&_[role=tab]]:min-h-11"><TabsTrigger value="permissions">{t("permissions")}</TabsTrigger><TabsTrigger value="public">{t("public")}</TabsTrigger></TabsList>
      <TabsContent value="permissions"><SharePermissions tenantId={tenantId} docId={docId} pageId={pageId} scope={scope} ownerName={ownerName} onChanged={onChanged} /></TabsContent>
      <TabsContent value="public"><SharePublic tenantId={tenantId} docId={docId} origin={origin} onChanged={onChanged} /></TabsContent>
    </Tabs>
  </PhoneDrawer>;
}
