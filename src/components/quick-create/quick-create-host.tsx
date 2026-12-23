"use client";
import { useTranslations } from "next-intl";
import type { QuickCreate } from "@/lib/quick-create";
import { QuickCommunity } from "./quick-community";
import { QuickCourse } from "./quick-course";
import { QuickDocument } from "./quick-document";
import { QuickEvent } from "./quick-event";
import { QuickExpense } from "./quick-expense";
import { QuickPerson } from "./quick-person";
import { QuickProject } from "./quick-project";
import { QuickFundraiser } from "./quick-fundraiser";
import { QuickGift } from "./quick-gift";
import { QuickNewTask } from "./quick-new-task";
import { QuickInvite } from "./quick-invite";
import { QuickMessage } from "./quick-message";
import { QuickNote } from "./quick-note";
import { QuickPersonalNote } from "./quick-personal-note";
import { QuickPrayer } from "./quick-prayer";
import { QuickReminder } from "./quick-reminder";
import { QuickQr } from "./quick-qr";
import { QuickResume } from "./quick-resume";
import { QuickTask } from "./quick-task";

/** Opens the form a phone Create row asks for, over the current page. Each kind is a form over an existing service; a kind without a form draws nothing. */
export function QuickCreateHost({ create, ministryName, onClose }: { create: QuickCreate | null; /** For the line under a sheet's title. */ ministryName?: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate");
  if (!create) return null;
  const { kind, tenantId } = create;
  if (kind === "gift") return <QuickGift key={kind} tenantId={tenantId} ministryName={ministryName} onClose={onClose} />;
  if (kind === "document") return <QuickDocument key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "person") return <QuickPerson key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "expense") return <QuickExpense key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "project") return <QuickProject key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "followUp" || kind === "reminder") return <QuickTask key={kind} kind={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "invite") return <QuickInvite key={kind} tenantId={tenantId} ministryName={ministryName} onClose={onClose} />;
  if (kind === "note") return <QuickNote key={kind} tenantId={tenantId} ministryName={ministryName} canLinkPerson={create.canLinkPerson ?? false} onClose={onClose} />;
  if (kind === "qr") return <QuickQr key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "message") return <QuickMessage key={kind} ministryName={ministryName} communities={create.communities ?? []} personal={tenantId === ""} onClose={onClose} />;
  if (kind === "myNote") return <QuickPersonalNote key={kind} onClose={onClose} />;
  if (kind === "prayer") return <QuickPrayer key={kind} onClose={onClose} />;
  if (kind === "myReminder") return <QuickReminder key={kind} onClose={onClose} />;
  if (kind === "task") return <QuickNewTask key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "event") return <QuickResume key={kind} draftKey={`${tenantId}:event`} title={t("eventTitle")} onClose={onClose}><QuickEvent tenantId={tenantId} canLinkProject={create.canLinkProject ?? false} onClose={onClose} /></QuickResume>;
  if (kind === "community") return <QuickResume key={kind} draftKey={`${tenantId}:community`} title={t("communityTitle")} onClose={onClose}><QuickCommunity tenantId={tenantId} onClose={onClose} /></QuickResume>;
  if (kind === "course") return <QuickResume key={kind} draftKey={`${tenantId}:course`} title={t("courseTitle")} onClose={onClose}><QuickCourse tenantId={tenantId} onClose={onClose} /></QuickResume>;
  if (kind === "fundraiser") return <QuickResume key={kind} draftKey={`${tenantId}:fundraiser`} title={t("fundraiserTitle")} onClose={onClose}><QuickFundraiser tenantId={tenantId} onClose={onClose} /></QuickResume>;
  return null;
}
