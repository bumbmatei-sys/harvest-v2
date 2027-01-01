/** Derived from Shadcn UI Kit item dashboard-modal4 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { CommunityPicker, type PickerCommunity } from "./community-picker";

export type AccessChoice = "public" | "unlisted" | "community" | "draft";
export const accessChoices = ["public", "unlisted", "community", "draft"] as const;

/**
 * "Who can open this" (kit item dashboard-modal4: a sharing dialog with one select for who can open it, the people list under it and a footer with Copy link).
 * The select is Public, Link only, Community members or Back to draft; the list is the ministry's communities (the kit's member list), and the footer's Copy link
 * opens the share dialog (dashboard-modal2). The kit's invite-by-email form is not used: access comes from joining a community, never from an invitation here.
 * Full screen on a phone. The access choice is applied with Done (the editor's draft, saved with Save); a community switch is applied at once.
 */
export function AccessDialog({ open, onOpenChange, value, onApply, canDraft, communities, linked, busy, disabled, shelvesReady, linkReady, onToggle, link }: {
  open: boolean; onOpenChange: (open: boolean) => void; value: AccessChoice; onApply: (choice: AccessChoice) => void;
  /** Back to draft is offered only for a published item. */ canDraft: boolean;
  communities: readonly PickerCommunity[]; linked: ReadonlySet<string>; busy: string | null; disabled: boolean;
  /** Community links need a published item. */ shelvesReady: boolean; /** A link that anyone can open exists: published and not members-only. */ linkReady: boolean; onToggle: (community: PickerCommunity, on: boolean) => void; /** The item's shareable address, built on the server. */ link: string;
}) {
  const t = useTranslations("Catalog.editor.access"), [choice, setChoice] = useState<AccessChoice>(value), [sharing, setSharing] = useState(false);
  const choices = accessChoices.filter((entry) => entry !== "draft" || canDraft);
  return <>
    <Dialog open={open} onOpenChange={(next) => { if (next) setChoice(value); onOpenChange(next); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] content-start overflow-y-auto max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none sm:max-h-[90dvh] sm:max-w-lg" data-access-dialog="">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className={choice === "community" ? undefined : "sr-only"}>{t("communityRule")}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="access-choice">{t("choiceLabel")}</FieldLabel>
          <Select value={choice} onValueChange={(next) => setChoice(next as AccessChoice)} disabled={disabled}>
            <SelectTrigger id="access-choice" className="min-h-11 w-full lg:min-h-9" data-access-choice=""><SelectValue /></SelectTrigger>
            <SelectContent>{choices.map((entry) => <SelectItem key={entry} value={entry}>{t(`choices.${entry}`)}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <section className="space-y-2" aria-labelledby="access-communities">
          <h3 id="access-communities" className="text-sm font-medium">{t("communitiesTitle")}</h3>
          {communities.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p>
            : !shelvesReady ? <p className="text-sm text-muted-foreground">{t("publishFirst")}</p>
            : <CommunityPicker communities={communities} linked={linked} busy={busy} disabled={disabled} onToggle={onToggle} />}
        </section>
        <DialogFooter className="sm:items-center sm:justify-between">
          <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" disabled={!linkReady} onClick={() => setSharing(true)}>
            <Link2 aria-hidden="true" />{t("copyLink")}
          </Button>
          <DialogClose asChild><Button type="button" className="min-h-11 lg:min-h-9" disabled={disabled} onClick={() => onApply(choice)}>{t("done")}</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={t("linkTitle")} />
  </>;
}
