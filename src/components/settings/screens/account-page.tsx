"use client";
import { Globe, Hash, KeyRound, Mail, Receipt, ShieldCheck, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { ShowFirstSteps } from "@/components/home/show-first-steps";
import { SettingsList } from "@/components/settings/settings-list";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountProfile } from "@/hooks/use-account-profile";

/**
 * Account, as in the Settings reference: Sign-in (the email address, which opens its change screen, and how you sign in), Account preferences (Language and region,
 * Purchases and receipts) and Account information. Security and devices come with the Privacy and security section.
 */
export function AccountPage({ accountId, onOpen }: { accountId?: string; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.account"), list = useTranslations("SettingsDialog.screens"), names = useTranslations("SettingsDialog.sectionNames"), languages = useTranslations("Profile"), { state } = useAccountProfile();
  if (state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div>;
  const profile = state.status === "ready" ? state.profile : null;
  const language = profile?.locale ? languages(`languages.${profile.locale as "en"}`) : t("automatic");
  return <div className="max-w-xl" data-settings-screen="account">
    <SettingsList groups={[
      { id: "sign-in", label: t("signIn"), rows: [
        { id: "email", kind: "open", icon: Mail, label: list("account/email"), value: profile?.email, onSelect: () => onOpen("account/email") },
        { id: "authentication", kind: "value", icon: KeyRound, label: t("authentication"), value: t("emailCode") },
      ] },
      { id: "preferences", label: t("preferences"), rows: [
        { id: "language", kind: "open", icon: Globe, label: list("account/language"), value: language, onSelect: () => onOpen("account/language") },
        { id: "purchases", kind: "link", icon: Receipt, label: list("account/purchases"), href: "/account/purchases" },
        { id: "security", kind: "open", icon: ShieldCheck, label: names("security"), onSelect: () => onOpen("security") },
      ] },
      { id: "information", label: t("information"), rows: [{ id: "type", kind: "value", icon: UserRound, label: t("accountType"), value: t("personal") }, ...(accountId ? [{ id: "account-id", kind: "copy" as const, icon: Hash, label: t("accountId"), value: accountId }] : [])] },
    ]} />
    <p className="st-note">{t("note")}</p>
    <ShowFirstSteps url="/api/account/first-steps" />
  </div>;
}
