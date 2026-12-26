import Link from "next/link";
import { useTranslations } from "next-intl";
import { PersonalizedCards } from "./personalized-cards";
import { MinistryHost } from "@/components/public-ministry/ministry-host";
import { ArrowRight, BookOpen, MessageCircle, UserRound, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LandingView } from "@/lib/connect-public";

// The guest landing for the HC-04 preview and HC-03 published campaign links. Only fields of the
// public projection are rendered. Guests only see choices that work (docs/plans/connect-qr-links.md, founder 13 Dec);
// staff see the others in Preview, marked as off until launch.
export function LandingContent({ landing, responseHref, invitationAvailable=false, preview=false, joinCode }: { landing: LandingView; responseHref?: string;invitationAvailable?:boolean; preview?:boolean;
  /** The code the guest arrived with (QR or short). Carried to the community page only so a join can add one to a count; it identifies the QR page, not the person. */
  joinCode?: string }) {
  const t = useTranslations("Connect");
  const intake = useTranslations("Intake");
  const invitation=useTranslations("Invitations");
  const editor = useTranslations("LandingEditor");
  const definition = landing.source === "campaign-link" ? landing.definition : undefined;
  const title = landing.source === "campaign-link" ? landing.title : null;
  const community = landing.source === "campaign-link" ? landing.community : undefined;
  const choices = ([{ key: "connection", Icon: MessageCircle }, { key: "account", Icon: UserRound }] as const)
    .map((choice) => ({ ...choice, works: Boolean(responseHref) && (choice.key === "connection" || invitationAvailable) }))
    .filter((choice) => choice.works || preview);
  return <div className="@container">
    <div className="mb-10 max-w-2xl space-y-5 sm:mb-14">
      {landing.source === "starter-preview" && <Badge variant="secondary">{t("preview")}</Badge>}
      {landing.source === "campaign-link" && landing.ministry && <MinistryHost name={landing.ministry.name} logoUrl={null} href={landing.ministry.handle ? `/@${encodeURIComponent(landing.ministry.handle)}` : undefined} />}
      {title && <p className="break-words text-base font-medium text-muted-foreground">{title}</p>}
      <h1 className="whitespace-pre-wrap [overflow-wrap:anywhere] text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{definition?.heading || t("welcome")}</h1>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-lg leading-relaxed text-muted-foreground">{definition?.message || t("welcomeBody")}</p>
      <p className="text-sm text-muted-foreground">{definition ? editor("offersNotice") : t("freeNotice")}</p>
      {definition && <Button asChild className="min-h-11 whitespace-normal"><Link prefetch={false} href="/resources/start">{editor("freeAction")}<ArrowRight aria-hidden="true" /></Link></Button>}
    </div>
    {definition && <PersonalizedCards definition={definition} />}
    <div className={cn("mt-8 grid gap-4", choices.length === 2 ? "@3xl:grid-cols-3" : choices.length === 1 ? "@3xl:grid-cols-2" : "max-w-xl")}>
      <Card className="border-foreground/30 bg-secondary">
        <CardHeader><BookOpen className="mb-3 size-6" aria-hidden="true" /><CardTitle><h2 className="text-xl leading-snug">{t("resourceTitle")}</h2></CardTitle><CardDescription className="text-base leading-relaxed">{t("resourceBody")}</CardDescription></CardHeader>
        <CardFooter className="mt-auto"><Button asChild className="min-h-11 w-full justify-between whitespace-normal text-start"><Link prefetch={false} href="/resources/start">{definition ? editor("freeAction") : t("browseResources")}<ArrowRight aria-hidden="true" /></Link></Button></CardFooter>
      </Card>
      {choices.map(({ key, Icon, works }) => <Card key={key}>
        <CardHeader><Icon className="mb-3 size-6" aria-hidden="true" /><CardTitle><h2 className="text-xl leading-snug">{t(`${key}Title`)}</h2></CardTitle><CardDescription className="text-base leading-relaxed">{key === "account" && invitationAvailable ? invitation("landingBody") : key === "connection" && responseHref ? intake("connectionBody") : t(`${key}Body`)}</CardDescription></CardHeader>
        <CardFooter className="mt-auto">{works && responseHref && !preview ? <Button asChild variant="outline" className="min-h-11 w-full whitespace-normal"><Link prefetch={false} href={responseHref}>{key === "account" ? invitation("landingAction") : intake("openForm")}</Link></Button>
          : <Button disabled variant="outline" className="min-h-11 w-full">{works ? (key === "account" ? invitation("landingAction") : intake("openForm")) : t("offUntilLaunch")}</Button>}</CardFooter>
      </Card>)}
    </div>
    {community && <section className="mt-8" aria-labelledby="landing-community">
      <Card data-slot="landing-community">
        <CardHeader className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2"><Users className="size-6" aria-hidden="true" /><Badge variant="secondary">{editor("communityBadge")}</Badge></div>
          <CardTitle className="min-w-0"><h2 id="landing-community" className="break-words text-xl leading-snug">{community.name}</h2></CardTitle>
          {community.tagline && <CardDescription className="min-w-0 break-words text-base leading-relaxed">{community.tagline}</CardDescription>}
        </CardHeader>
        <CardFooter className="mt-auto">{preview ? <Button disabled variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto">{editor("viewCommunity")}</Button>
          : <Button asChild variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto"><Link prefetch={false} href={`/communities/${community.slug}${joinCode ? `?qr=${joinCode}` : ""}`}>{editor("viewCommunity")}<ArrowRight aria-hidden="true" /></Link></Button>}</CardFooter>
      </Card>
    </section>}
  </div>;
}
