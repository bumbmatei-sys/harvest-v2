import { PowerOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Banner, BannerContent, BannerIcon, BannerTitle } from "@/components/ui/banner";
import { useSendEnabled } from "@/components/social/auto-dm/sender-state";

/** Sending is hard-off (SOCIAL_AUTO_DM_SENDER_ENABLED is a literal false): the screens say so on every page, in every state. */
export function HardOffNotice({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("SocialAutoDm.hardOff"), sendEnabled = useSendEnabled();
  if (sendEnabled) return null;
  // Phones (banner1, approved 9 Dec, again 10 Dec for M7b): one warning bar with the title only; the explanation is the desktop card's.
  return <>
    <Banner variant="warning" role="note" className="rounded-xl lg:hidden" data-testid="hard-off-banner"><BannerIcon><PowerOff /></BannerIcon><BannerContent><BannerTitle>{t("title")}</BannerTitle></BannerContent></Banner>
    <Alert data-testid="hard-off-notice" role="note" className="max-lg:hidden"><PowerOff aria-hidden="true" /><AlertTitle>{t("title")}</AlertTitle>
      {!compact && <AlertDescription>{t("body")}</AlertDescription>}</Alert>
  </>;
}
