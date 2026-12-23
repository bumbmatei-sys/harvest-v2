/** Harvest composition: the public church page's own component (ChurchPage) drawn from the form's draft in the shared phone drawer or side sheet; no kit code of its own. */
"use client";
import { useTranslations } from "next-intl";
import { ChurchPage, type ChurchPageData } from "@/components/churches/church-page";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { serviceReady } from "@/lib/church-services";
import type { MinistryPageDraft, TextField } from "@/lib/ministry-page";

/** What the church page would show for this draft: only what is switched on, as the page's own read does. */
function pageData(tenantId: string, name: string, draft: MinistryPageDraft, logo: string | null, cover: string | null): ChurchPageData {
  const on = (field: TextField) => draft.text[field].visibility === "public" ? draft.text[field].value.trim() || undefined : undefined;
  const links = draft.socialLinks.visibility === "public" ? draft.socialLinks.items.filter((link) => link.url.trim()).map(({ label, url }) => ({ label, url })) : [];
  return {
    church: { ministryId: tenantId, name, listed: false, home: false, belongs: true, hasLogo: false, hasCover: false, timeZone: "UTC",
      logo: draft.images.logo.visibility === "public" ? logo : null, cover: draft.images.cover.visibility === "public" ? cover : null,
      fields: { tradition: on("tradition"), description: on("description"), website: on("website"), email: on("email"), phone: on("phone"), pastor: on("pastor"), socialLinks: links, languages: draft.languages, accessibility: draft.accessibility },
      locations: draft.locations.filter((place) => place.visibility === "public").map((place) => ({ name: place.name, address1: place.address1, address2: place.address2 || null, city: place.city,
        region: place.region || null, postalCode: place.postalCode || null, country: place.country, serviceTimes: place.serviceTimes.filter((line) => line.trim()),
        services: place.services.filter(serviceReady).map(({ day, time, name: service }) => ({ day, time, name: service })), latitude: null, longitude: null })) },
    communities: [], courses: [], events: [], following: false, eventsHandle: null, serving: { shifts: [], canAssign: false },
  };
}

export function ChurchPreview({ open, onOpenChange, tenantId, name, draft, logo, cover }: { open: boolean; onOpenChange: (open: boolean) => void; tenantId: string; name: string; draft: MinistryPageDraft; logo: string | null; cover: string | null }) {
  const t = useTranslations("SettingsScreens.church"), phone = !useMediaQuery("(min-width: 1024px)");
  // Nothing in it can be pressed: it only shows what people will see.
  const body = <div inert className="@container px-4 pb-8 lg:px-6"><ChurchPage data={pageData(tenantId, name, draft, logo, cover)} currentHome={null} /></div>;
  if (phone) return <PhoneDrawer open={open} onOpenChange={onOpenChange} size="full" title={t("preview")} data-church-preview="">{body}</PhoneDrawer>;
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 pt-12 sm:max-w-4xl" aria-describedby={undefined} data-church-preview="">
      <SheetHeader className="sr-only"><SheetTitle>{t("preview")}</SheetTitle></SheetHeader>
      {body}
    </SheetContent>
  </Sheet>;
}
