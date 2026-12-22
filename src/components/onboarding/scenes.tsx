"use client";
/**
 * The first-run illustrations, ported from the founder's mockup (docs/design/reference/onboarding/onboarding-reference.html): the welcome cards' hero art and the tour's scenes.
 * Everything visible is a message (Onboarding.scene), every colour a --ob-* token, every icon a Lucide icon at the mockup's stroke.
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Bookmark, BookOpen, CalendarDays, Check, Church, Clock, Folder, Globe, Heart, LayoutGrid, Mail, MessageSquare, Mic, Pencil, Search, UsersRound, UserRound, Video, DollarSign, Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatReference } from "@/lib/bible/reference";
import { createServerBibleClient } from "@/lib/bible/server-client";
import type { BibleVerse } from "@/lib/bible/types";

export const icons = { user: UserRound, people: UsersRound, church: Church, book: BookOpen, heart: Heart, globe: Globe, mic: Mic, video: Video, grid: LayoutGrid, calendar: CalendarDays, lock: Lock, mail: Mail,
  search: Search, message: MessageSquare, folder: Folder, money: DollarSign, pen: Pencil, clock: Clock, check: Check, bookmark: Bookmark } as const satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof icons;
export function Ic({ name, size = 20 }: { name: IconName; size?: number }) {
  const Icon = icons[name];
  return <Icon aria-hidden="true" width={size} height={size} strokeWidth={1.7} />;
}

/** The mockup's landscape cover art (a sunrise over hills; kind 1 adds a church): three palettes, --ob-art-N-a..f (the mockup's own in Original, the theme's artwork families in every other palette). */
function Landscape({ kind }: { kind: number }) {
  const id = useId(), n = (kind % 3) + 1, [a, b, c, d, e, f] = ["a", "b", "c", "d", "e", "f"].map((letter) => `var(--ob-art-${n}-${letter})`);
  return <svg viewBox="0 0 360 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id={id} x2="0" y2="1"><stop stopColor={a} /><stop offset=".58" stopColor={b} /><stop offset="1" stopColor={c} /></linearGradient></defs>
    <rect width="360" height="170" fill={`url(#${id})`} /><circle cx="244" cy="68" r="26" fill={c} /><path d="M0 94L38 71 60 81 94 48 137 80 165 65 191 80 224 66 267 93 305 58 360 90V170H0" fill={d} />
    <path d="M0 100Q58 75 110 101T222 108T360 87V170H0" fill={e} /><path d="M0 110Q65 100 131 129T266 121T360 109V170H0" fill={f} /><path d="M120 170Q195 140 151 130T189 107Q139 124 169 130T159 170" fill={c} opacity=".5" />
    <g stroke={f} strokeWidth="1.5" fill="none"><path d="M65 36q5-4 9 2 3-6 9-3M81 26q4-3 7 1 3-4 7-2M101 39q4-3 7 1 3-4 7-2" /></g>
    {kind === 1 && <><g fill={f}><path d="M256 113V80l14-12 15 12v33M264 71V53l6-10 6 10v18" /><path stroke={f} strokeWidth="2" d="M270 36v12m-5-8h10" /></g><path fill={c} d="M267 110V96q3-6 6 0v14M260 86h4v7h-4M277 86h4v7h-4" /></>}
  </svg>;
}
export function Cover({ title, kind = 0, sub, image }: { title: string; kind?: number; sub: string; /** A real cover image from Harvest's own file route; none draws the landscape. */ image?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <div className="ob-cover">{image ? <img src={image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <Landscape kind={kind} />}<div className="ob-covertext" style={{ whiteSpace: "pre-line" }}><small>{sub}</small>{title}</div></div>;
}
function Ava({ text, i = 0 }: { text: string; i?: number }) { return <span className="ob-avatar" style={{ background: `var(--ob-avatar-${(i % 4) + 1})` }}>{text}</span>; }
function Faces() { const t = useTranslations("Onboarding.scene"); return <div className="ob-faces"><Ava text={t("faceA")} /><Ava text={t("faceB")} i={1} /><Ava text={t("faceC")} i={2} /><Ava text={t("faceMore")} i={3} /></div>; }
function Bars() { return <div className="ob-bars" aria-hidden="true">{[23, 43, 33, 60, 37, 75, 47, 63, 82, 69, 92, 100].map((h, index) => <i key={index} style={{ height: `${h}%` }} />)}</div>; }
function Pill({ children, style }: { children: ReactNode; style?: CSSProperties }) { return <div className="ob-pill" style={style}><Ic name="check" size={16} />{children}</div>; }
export function Tick({ children }: { children: ReactNode }) { return <div className="ob-tick"><Ic name="check" size={15} />{children}</div>; }
export function Tile({ name }: { name: IconName }) { return <span className="ob-tile"><Ic name={name} size={18} /></span>; }
function Cr({ icon, title, sub, end }: { icon: IconName; title: string; sub: string; end?: ReactNode }) {
  return <div className="ob-cr"><Tile name={icon} /><div style={{ flex: 1 }}><b>{title}</b><br /><small>{sub}</small></div>{end}</div>;
}
function Float({ children, width = 92, className }: { children: ReactNode; width?: number; className?: string }) { return <div className={cn("ob-float", className)} style={{ width: `${width}%` }}>{children}</div>; }

/** The welcome cards' hero: the ministry board or the personal home art. */
export function Artwork({ work }: { work: boolean }) {
  const t = useTranslations("Onboarding.scene");
  return work
    ? <div className="ob-board"><div className="ob-float"><small>{t("projects")}</small><h3>{t("summerOutreach")}</h3><Cover title={t("goTogether")} kind={2} sub={t("mission")} /><Cr icon="calendar" title={t("teamGathering")} sub={t("saturday")} /><Cr icon="people" title={t("followUp")} sub={t("threeTasks")} /></div>
      <div className="ob-float"><small>{t("giving")}</small><h2>{t("amount")}</h2><Bars /></div><div className="ob-float"><small>{t("people")}</small><h3>{t("ministryTeam")}</h3><Faces /></div></div>
    : <div className="ob-homeart"><div className="ob-float ob-one"><Cover title={t("sermon")} kind={0} sub={t("bibleStudy")} /><h3>{t("walkingWithJesus")}</h3><small>{t("lesson3of8")}</small><div className="ob-bar"><i style={{ width: "38%" }} /></div></div>
      <div className="ob-float ob-two"><small>{t("myCommunities")}</small><h3>{t("youngAdults")}</h3><Faces /></div></div>;
}

/** Matthew 5:14 and 16 read from the imported King James text; while it loads, or where no text is imported, the card shows its title only. */
function BibleVerses() {
  const t = useTranslations("Onboarding.scene");
  const [verses, setVerses] = useState<readonly BibleVerse[]>([]);
  useEffect(() => {
    let live = true;
    void createServerBibleClient({ storage: null }).getVerses("KJV", { book: "MAT", chapter: 5, verse: 14, endVerse: 16 })
      .then((found) => { if (live) setVerses(found); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const words = (number: number) => verses.find((verse) => verse.number === number)?.segments.map((segment) => segment.text).join("");
  const first = words(14), third = words(16), clause = third?.slice(0, third.indexOf(",") + 1 || undefined).replace(/,$/, "");
  return <Float><div className="ob-between"><b>{formatReference({ book: "MAT", chapter: 5 })}</b><Ic name="book" size={18} /></div>
    {first && <div className="ob-quote"><small>{14}</small> {first}</div>}
    {clause && <><div className="ob-quote"><small>{16}</small> <span className="ob-mark">{clause}</span>{t("ellipsis")}</div><small>{t("kjv")}</small></>}</Float>;
}

export type SceneId = "bible" | "church" | "community" | "course" | "serve" | "workspace" | "people" | "projects" | "giving" | "inbox";
export function Scene({ id }: { id: SceneId }) {
  const t = useTranslations("Onboarding.scene");
  const body: Record<SceneId, ReactNode> = {
    bible: <><BibleVerses />
      <div><span className="ob-tag">{t("highlight")}</span> <span className="ob-tag">{t("addNote")}</span> <span className="ob-tag">{t("save")}</span></div><Pill>{t("savedToLibrary")}</Pill></>,
    church: <><div className="ob-pill" style={{ width: "93%", justifyContent: "flex-start" }}><Ic name="search" size={17} /> {t("orlando")}</div>
      <Float><Cover title={t("graceChurch")} kind={1} sub={t("sunday10")} /><div className="ob-between"><div><h3>{t("graceChurch")}</h3><small>{t("downtown")}</small></div><span className="ob-badge">{t("viewChurch")}</span></div></Float>
      <Float width={83}><Cr icon="church" title={t("hopeFellowship")} sub={t("sunday11")} /></Float></>,
    community: <><Float><div className="ob-between"><h3>{t("youngAdults")}</h3><Faces /></div><div className="ob-sep" /><div className="ob-row"><Ava text={t("faceA")} /><div><b>{t("anna")}</b><br /><small>{t("today942")}</small></div></div><p>{t("annaMessage")}</p></Float>
      <Float width={82}><Cr icon="calendar" title={t("bibleStudyEvent")} sub={t("friday7")} end={<span className="ob-badge">{t("going")}</span>} /></Float><Pill>{t("addedToCalendar")}</Pill></>,
    course: <><Float><Cover title={t("foundations")} kind={2} sub={t("course")} /><h3>{t("learningToPray")}</h3><small>{t("lesson3of8Time")}</small><div className="ob-bar"><i style={{ width: "38%" }} /></div></Float>
      <Float width={84}><Cr icon="video" title={t("lifeOfJesus")} sub={t("sixLessons")} /><Cr icon="book" title={t("discipleshipGuide")} sub={t("readingGuide")} /></Float></>,
    serve: <><Float><Cover title={t("serveCity")} kind={1} sub={t("opportunities")} /><h3>{t("communityOutreach")}</h3><small>{t("saturdayHours")}</small><div className="ob-sep" /><div className="ob-between"><Faces /><span className="ob-badge">{t("volunteersWelcome")}</span></div></Float>
      <Float width={82}><Cr icon="heart" title={t("hospitality")} sub={t("exploreWays")} /></Float></>,
    workspace: <><div style={{ transform: "scale(.96)" }}><Artwork work /></div><Pill>{t("everythingInOne")}</Pill></>,
    people: <><Float><div className="ob-row"><Ava text={t("faceJS")} i={1} /><div><h3>{t("jordanSmith")}</h3><small>{t("ministryPartner")}</small></div></div><div className="ob-sep" /><small>{t("lastConversation")}</small><p>{t("jordanNote")}</p><span className="ob-tag">{t("volunteer")}</span> <span className="ob-tag">{t("orlandoTag")}</span></Float>
      <Float width={84}><Cr icon="clock" title={t("followUpJordan")} sub={t("tomorrow10")} /></Float><Pill>{t("reminderAdded")}</Pill></>,
    projects: <><Float><Cover title={t("summerOutreach")} kind={0} sub={t("project")} /><div className="ob-between"><h3>{t("teamTasks")}</h3><Faces /></div><Cr icon="check" title={t("confirmVenue")} sub={t("completed")} /><Cr icon="calendar" title={t("volunteerBriefing")} sub={t("friday6")} /></Float>
      <Float width={76}><div className="ob-between"><h3>{t("responseForm")}</h3><span className="ob-badge">{t("draft")}</span></div></Float></>,
    giving: <><Float><small>{t("summerGifts")}</small><div className="ob-number">{t("amount")}</div><Bars /><div className="ob-sep" /><div className="ob-between"><small>{t("expenses")}</small><b>{t("expenseAmount")}</b></div><br /><div className="ob-between"><small>{t("remaining")}</small><b style={{ color: "var(--ob-green)" }}>{t("remainingAmount")}</b></div></Float>
      <Float width={83}><Cr icon="heart" title={t("newGift")} sub={t("giftLine")} /></Float><Pill>{t("recordedInFinance")}</Pill></>,
    inbox: <><Float><div className="ob-between"><h3>{t("inbox")}</h3><span className="ob-badge">{t("threeNew")}</span></div><Cr icon="message" title={t("communityMessage")} sub={t("canIJoin")} /><Cr icon="mail" title={t("teamEmail")} sub={t("venueConfirmed")} /><Cr icon="heart" title={t("comment")} sub={t("prayingNote")} /></Float>
      <Float width={82}><small>{t("newPostDraft")}</small><p>{t("postBody")}</p></Float><Pill>{t("draftSaved")}</Pill></>,
  };
  return <div className="ob-scene">{body[id]}</div>;
}

/** The mockup's pixel wheat (its inline `logo` SVG, 24 x 30, crisp edges), filled by the onboarding gold token. Onboarding screens only; the app's own mark stays HarvestLogo. */
export function PixelWheat({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 30" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path d="M10 1h4v3h2v5h-3v3h-2V9H8V4h2zM2 7h4v2h3v3h2v4H7v-2H4v-3H2zM22 7h-4v2h-3v3h-2v4h4v-2h3v-3h2zM2 15h4v2h3v2h2v4H7v-2H4v-3H2zM22 15h-4v2h-3v2h-2v4h4v-2h3v-3h2zM11 12h2v17h-2z" /></svg>;
}
