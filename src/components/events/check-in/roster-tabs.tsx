"use client";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckInView } from "./check-in-view";

/** Responses and Check-in on the event roster (prototype: Overview / Attendees segments). The choice is kept in the address (?view=check-in) without a reload. */
export function RosterTabs({ initial, tenantId, eventId, userId, responses }: { initial: "responses" | "check-in"; tenantId: string; eventId: string; userId: string; responses: ReactNode }) {
  const t = useTranslations("CheckIn");
  const [view, setView] = useState(initial);
  function choose(next: string) {
    const value = next === "check-in" ? "check-in" : "responses";
    setView(value);
    const url = new URL(window.location.href);
    if (value === "check-in") url.searchParams.set("view", "check-in"); else url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);
  }
  return <Tabs value={view} onValueChange={choose} className="min-w-0 gap-4 max-lg:pt-3">
    <TabsList aria-label={t("tabsLabel")}>
      <TabsTrigger value="responses">{t("tabResponses")}</TabsTrigger>
      <TabsTrigger value="check-in">{t("tabCheckIn")}</TabsTrigger>
    </TabsList>
    <TabsContent value="responses" className="min-w-0">{responses}</TabsContent>
    <TabsContent value="check-in" className="min-w-0">{view === "check-in" && <CheckInView tenantId={tenantId} eventId={eventId} userId={userId} />}</TabsContent>
  </Tabs>;
}
