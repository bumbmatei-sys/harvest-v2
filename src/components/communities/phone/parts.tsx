/** Server-rendered pieces of the community phone screens (founder mockup): product art and cards, the date box, post cards, channel rows and the hero. Styles: community-phone.css. */
import Image from "next/image";
import { CalmCover } from "@/components/cards/calm-cover";
import { Ava, Ic } from "./ui";
import { Logo, SheetButton } from "./phone-chrome";
import type { DirectoryMember } from "@/server/community-forum";

/** The date box: the month above the day, in the event's own time zone. */
export function DateBox({ startsAt, timeZone, locale }: { startsAt: string; timeZone: string; locale: string }) {
  const date = new Date(startsAt);
  const month = new Intl.DateTimeFormat(locale, { month: "short", timeZone }).format(date).replace(".", "").toUpperCase(), day = new Intl.DateTimeFormat(locale, { day: "2-digit", timeZone }).format(date);
  return <span className="cp-date" aria-hidden="true"><span>{month}</span>{day}</span>;
}

export function Hero({ slug, name, description, members, cover, labels }: { slug: string; name: string; description: string | null; members: DirectoryMember[]; /** The cover's file id, or null for the calm landscape. */ cover: string | null;
  labels: { joined: string; invite: string; members: string; membersSheet: string } }) {
  return <div className="cp-card" data-community-hero="">
    <div className="cp-cover" aria-hidden="true">{cover ? <Image unoptimized src={`/communities/${encodeURIComponent(slug)}/cover?v=${cover}`} alt="" width={720} height={284} /> : <CalmCover seed={slug} />}</div>
    <div className="cp-heroBody">
      <Logo slug={slug} hero />
      <span className="cp-memberStatus"><Ic name="check" />{labels.joined}</span>
      <h1 className="cp-h1">{name}</h1>
      {description && <p className="cp-p">{description}</p>}
      <div className="cp-between" style={description ? undefined : { marginTop: 15 }}>
        <SheetButton sheet="members" className="cp-btn cp-row cp-tap" aria-label={labels.membersSheet}>
          <span className="cp-stack">{members.slice(0, 4).map((member) => <Ava key={member.userId} id={member.userId} name={member.name} />)}</span><span className="cp-muted">{labels.members}</span>
        </SheetButton>
        <SheetButton sheet="invite" className="cp-btn cp-secondary"><Ic name="plus" />{labels.invite}</SheetButton>
      </div>
    </div>
  </div>;
}
