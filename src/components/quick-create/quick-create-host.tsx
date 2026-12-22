"use client";
import type { QuickCreate } from "@/lib/quick-create";
import { QuickGift } from "./quick-gift";
import { QuickInvite } from "./quick-invite";
import { QuickMessage } from "./quick-message";
import { QuickNote } from "./quick-note";
import { QuickQr } from "./quick-qr";
import { QuickTask } from "./quick-task";

/** Opens the form a phone Create row asks for, over the current page. Each kind is a form over an existing service; a kind without a form draws nothing. */
export function QuickCreateHost({ create, ministryName, onClose }: { create: QuickCreate | null; /** For the line under a sheet's title. */ ministryName?: string; onClose: () => void }) {
  if (!create) return null;
  const { kind, tenantId } = create;
  if (kind === "gift") return <QuickGift key={kind} tenantId={tenantId} ministryName={ministryName} onClose={onClose} />;
  if (kind === "followUp" || kind === "reminder") return <QuickTask key={kind} kind={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "invite") return <QuickInvite key={kind} tenantId={tenantId} ministryName={ministryName} onClose={onClose} />;
  if (kind === "note") return <QuickNote key={kind} tenantId={tenantId} ministryName={ministryName} canLinkPerson={create.canLinkPerson ?? false} onClose={onClose} />;
  if (kind === "qr") return <QuickQr key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "message") return <QuickMessage key={kind} ministryName={ministryName} communities={create.communities ?? []} onClose={onClose} />;
  return null;
}
