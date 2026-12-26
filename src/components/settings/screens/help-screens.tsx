"use client";
import { useEffect, useState } from "react";
import { BookOpen, Bell, Flag, Gift, Church, CircleHelp, FileText, Lightbulb, List, Mail, MessageSquareWarning, SlidersHorizontal, Sparkles, TriangleAlert, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { HelpFaq } from "@/components/account/help-faq";
import { SettingsList } from "@/components/settings/settings-list";
import { useLegalPages } from "@/components/legal/legal-provider";
import { legalIds } from "@/content/legal/documents";
import { useSoonRows } from "@/components/settings/soon-rows";
import { Tile } from "@/components/help/help-parts";
import { HelpKnownIssues, HelpWhatsNew } from "@/components/help/help-news";
import { HelpReportForm } from "@/components/help/help-report";
import { HelpReports, HelpReportView } from "@/components/help/help-reports";
import { HelpSentScreen } from "@/components/help/help-sent";
import { useRequest } from "@/hooks/use-request";
import type { HelpReportRow } from "@/lib/help";

/**
 * Help, as in the Settings reference, with the parts that work today: Frequently asked questions (the free app's answers, the shared accordion) and Getting started
 * (rows that open the Settings screens a new person needs). Contact support, Report a problem, Terms and About wait for a decided support address and approved documents.
 */
export function HelpScreens({ screen, item = null, ministry, supportEmail, help, onOpen, onTitle }: { screen: string | null; /** The report open in "Your reports". */ item?: string | null; ministry: boolean; supportEmail?: string | null; help?: { version: string }; onOpen: (key: string) => void; onTitle?: (title: string | null) => void }) {
  const h = useTranslations("Help");
  const [updates, setUpdates] = useState(0), request = useRequest();
  const legal = useTranslations("Legal"), legalOn = useLegalPages();
  // "1 update" on Your reports: reports with an answer or a new state not yet opened.
  useEffect(() => { if (!help || screen !== null) return; let live = true; void request<HelpReportRow[]>("/api/help/reports", { method: "GET" }).then((r) => { if (live && r.ok) setUpdates(r.data.filter((row) => row.unread).length); }); return () => { live = false; }; }, [help, screen, request]);
  const oneOpen = screen === "reports" && item !== null;
  useEffect(() => { onTitle?.(oneOpen ? h("yourReport") : null); return () => onTitle?.(null); }, [oneOpen, onTitle, h]);
  const t = useTranslations("SettingsScreens.help"), list = useTranslations("SettingsDialog.screens"), root = useTranslations("SettingsDialog"), soon = useSoonRows();
  if (help && (screen === "report" || screen === "idea")) return <div className="h-full max-w-xl"><HelpReportForm key={screen} kind={screen === "report" ? "problem" : "idea"} version={help.version} onSent={() => onOpen("help/sent")} onCancel={() => onOpen("help")} /></div>;
  if (help && screen === "sent") return <HelpSentScreen onReports={() => onOpen("help/reports")} onDone={() => onOpen("help")} />;
  if (help && screen === "reports") return <div className="min-h-full max-w-xl">{item ? <HelpReportView key={item} id={item} /> : <HelpReports onOpen={(id) => onOpen(`help/reports/${id}`)} />}</div>;
  if (help && screen === "news") return <div className="max-w-xl"><HelpWhatsNew /></div>;
  if (help && screen === "issues") return <div className="max-w-xl"><HelpKnownIssues onReport={() => onOpen("help/report")} /></div>;
  if (screen === "faq") return <div className="max-w-xl" data-settings-screen="help/faq"><HelpFaq settings /></div>;
  if (screen === "start") return <div className="max-w-xl" data-settings-screen="help/start">
    <SettingsList groups={[{ id: "explore", label: t("explore"), rows: [
      { id: "profile", kind: "open", icon: UserRound, label: t("profile"), onSelect: () => onOpen("profile") },
      { id: "preferences", kind: "open", icon: SlidersHorizontal, label: t("preferences"), onSelect: () => onOpen("account/language") },
      { id: "notifications", kind: "open", icon: Bell, label: t("notifications"), onSelect: () => onOpen("notifications") },
      ...(ministry ? [{ id: "ministry", kind: "open" as const, icon: Church, label: t("ministry"), onSelect: () => onOpen("ministry") }] : []),
    ] }]} />
  </div>;
  // The three texts while the legal pages are on; "Coming soon" until then.
  const legalRows = legalOn ? legalIds.map((id) => ({ id: `legal-${id}`, kind: "link" as const, icon: FileText, label: legal(`short.${id}`), href: `/legal/${id}` }))
    : [{ id: "legal", kind: "open" as const, icon: FileText, label: t("legal"), value: root("comingSoon"), onSelect: () => onOpen("help/soon/legal") }];
  const support = supportEmail ? [{ id: "contactSupport", kind: "link" as const, icon: Mail, label: root("soonRows.contactSupport"), value: supportEmail, href: `mailto:${supportEmail}` }] : soon(Mail, ["contactSupport"]);
  const first = [
    { id: "faq", kind: "open" as const, icon: CircleHelp, leading: <Tile icon={CircleHelp} tone="blue" />, label: list("help/faq"), onSelect: () => onOpen("help/faq") },
    { id: "start", kind: "open" as const, icon: BookOpen, leading: <Tile icon={BookOpen} tone="green" />, label: list("help/start"), onSelect: () => onOpen("help/start") },
    { id: "resources", kind: "link" as const, icon: Gift, leading: <Tile icon={Gift} tone="violet" />, label: t("resources"), href: "/resources/start" },
  ];
  // Where Help's own features are off, the list stays as it was.
  if (!help) return <div className="max-w-xl" data-settings-screen="help">
    <SettingsList groups={[{ id: "get-help", label: t("getHelp"), rows: [...first.map((row) => ({ ...row, leading: undefined })), ...support, ...soon(MessageSquareWarning, ["reportProblem"])] }, { id: "information", label: t("information"), rows: legalRows }]} />
  </div>;
  return <div className="max-w-xl" data-settings-screen="help">
    <SettingsList groups={[{ id: "get-help", label: t("getHelp"), rows: [...first, ...support] },
      { id: "tell-us", label: h("tellUs"), rows: [
        { id: "reportProblem", kind: "open", icon: Flag, leading: <Tile icon={Flag} tone="red" />, label: h("report"), onSelect: () => onOpen("help/report") },
        { id: "idea", kind: "open", icon: Lightbulb, leading: <Tile icon={Lightbulb} tone="gold" />, label: h("idea"), onSelect: () => onOpen("help/idea") },
        { id: "reports", kind: "open", icon: List, leading: <Tile icon={List} tone="violet" />, label: h("yourReports"), value: updates > 0 ? h("updates", { count: updates }) : undefined, onSelect: () => onOpen("help/reports") },
      ] },
      { id: "harvest", label: "Harvest", rows: [
        { id: "news", kind: "open", icon: Sparkles, leading: <Tile icon={Sparkles} tone="blue" />, label: h("whatsNew"), onSelect: () => onOpen("help/news") },
        { id: "issues", kind: "open", icon: TriangleAlert, leading: <Tile icon={TriangleAlert} tone="orange" />, label: h("knownIssues"), onSelect: () => onOpen("help/issues") },
        ...legalRows,
      ] }]} />
  </div>;
}
