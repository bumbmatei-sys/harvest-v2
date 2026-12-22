/** Derived from Shadcn UI Kit item drawer1 (free), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneDrawer } from "@/components/phone-drawer";
import { SharePermissions } from "@/components/docs/share-permissions";
import { SharePublic } from "@/components/docs/share-public";

export type ShareScope = "page" | "doc";
export type ShareTab = "permissions" | "public";

/** The share sheet, full height: Done in the corner and two tabs, Permissions (members and roles) and Public (publish on the web; the doc's public link). */
export function ShareSheet({ open, onOpenChange, scope, tab, onTab, tenantId, docId, pageId, origin, ownerName, onChanged }: {
  open: boolean; onOpenChange: (open: boolean) => void; scope: ShareScope; tab: ShareTab; onTab: (tab: ShareTab) => void; tenantId: string; docId: string; pageId: string; origin: string; ownerName: string; onChanged: () => void;
}) {
  const t = useTranslations("Docs");
  return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={t("share")} size="full" trailing={<Button type="button" variant="ghost" className="min-h-11 px-2 font-semibold" onClick={() => onOpenChange(false)}>{t("done")}</Button>} data-docs-share-sheet="">
    <Tabs value={tab} onValueChange={(v) => onTab(v as ShareTab)}>
      <TabsList className="mx-4 grid w-[calc(100%-2rem)] grid-cols-2 bg-transparent [&_[role=tab]]:min-h-11"><TabsTrigger value="permissions">{t("permissions")}</TabsTrigger><TabsTrigger value="public">{t("public")}</TabsTrigger></TabsList>
      <TabsContent value="permissions"><SharePermissions tenantId={tenantId} docId={docId} pageId={pageId} scope={scope} ownerName={ownerName} onChanged={onChanged} /></TabsContent>
      <TabsContent value="public"><SharePublic tenantId={tenantId} docId={docId} origin={origin} onChanged={onChanged} /></TabsContent>
    </Tabs>
  </PhoneDrawer>;
}
