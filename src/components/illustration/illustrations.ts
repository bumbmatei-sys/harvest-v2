import type { ComponentType } from "react";
import { EmptyList } from "./art/empty-list";
import { EmptyPeople } from "./art/empty-people";
import { EmptyFiles } from "./art/empty-files";
import { EmptyEvents } from "./art/empty-events";
import { EmptyMessages } from "./art/empty-messages";
import { EmptyGiving } from "./art/empty-giving";
import { EmptyCourses } from "./art/empty-courses";
import { EmptyCommunity } from "./art/empty-community";
import { EmptySearch } from "./art/empty-search";
import { EmptyNotes } from "./art/empty-notes";
import { EmptySaved } from "./art/empty-saved";
import { EmptyPrayer } from "./art/empty-prayer";
import { EmptyNotifications } from "./art/empty-notifications";
import { EmptyTasks } from "./art/empty-tasks";
import { EmptyServing } from "./art/empty-serving";
import { EmptyPurchases } from "./art/empty-purchases";
import { EmptyChart } from "./art/empty-chart";
import { EmptyConnect } from "./art/empty-connect";
import { EmptyReading } from "./art/empty-reading";
import { EmptyLive } from "./art/empty-live";
import { EmptyPoints } from "./art/empty-points";
import { EmptyAds } from "./art/empty-ads";
import { EmptyReplies } from "./art/empty-replies";
import { EmptyNewsletter } from "./art/empty-newsletter";
import { EmptyCheckIn } from "./art/empty-check-in";
import { EmptyProducts } from "./art/empty-products";
import { EmptyWaiting } from "./art/empty-waiting";
import { EmptyBookings } from "./art/empty-bookings";
import { EmptyTimes } from "./art/empty-times";
import { SuccessBooked } from "./art/success-booked";
import { Success } from "./art/success";
import { ErrorArt } from "./art/error";
import { NoAccess } from "./art/no-access";
import { Offline } from "./art/offline";
import { NotFound } from "./art/not-found";
import { CoverBlank } from "./art/cover-blank";
import { CoverMeetingNotes } from "./art/cover-meeting-notes";
import { CoverSermonNotes } from "./art/cover-sermon-notes";
import { CoverPlan } from "./art/cover-plan";
import { CoverSignUp } from "./art/cover-sign-up";
import { CoverPrayerRequest } from "./art/cover-prayer-request";
import { CoverVolunteer } from "./art/cover-volunteer";
import { CoverAnnouncement } from "./art/cover-announcement";
import { CoverWeeklyUpdate } from "./art/cover-weekly-update";
import { CoverEventInvite } from "./art/cover-event-invite";
import { AdAwareness } from "./art/ad-awareness";
import { AdTraffic } from "./art/ad-traffic";
import { AdEngagement } from "./art/ad-engagement";
import { AdVideoViews } from "./art/ad-video-views";
import { AdLeadGeneration } from "./art/ad-lead-generation";
import { AdMessages } from "./art/ad-messages";
import { AdConversions } from "./art/ad-conversions";
import { AdAppPromotion } from "./art/ad-app-promotion";
import { AdObjective } from "./art/ad-objective";
import { HelpSent } from "./art/help-sent";
import { HelpOffline } from "./art/help-offline";
import { HelpServing } from "./art/help-serving";
import { HelpAllWell } from "./art/help-all-well";
import { MinistryClosing } from "./art/ministry-closing";
import { MinistryLock } from "./art/ministry-lock";
import { MinistryOpen } from "./art/ministry-open";
import { MinistryWaiting } from "./art/ministry-waiting";
import { MinistryYours } from "./art/ministry-yours";
import { TeamCheck } from "./art/team-check";
import { EmptyChurches } from "./art/empty-churches";
import { EmptyMinisters } from "./art/empty-ministers";

/**
 * The illustration registry (founder exception, 11 Dec 2026: the one set of pictures drawn in code). Each name maps to one small SVG component in ./art,
 * drawn on the reference's 160 by 150 grid. `<Illustration name="…" />` renders them; the preview page lists them by group.
 */
export const illustrations = {
  emptyList: EmptyList,
  emptyPeople: EmptyPeople,
  emptyFiles: EmptyFiles,
  emptyEvents: EmptyEvents,
  emptyMessages: EmptyMessages,
  emptyGiving: EmptyGiving,
  emptyCourses: EmptyCourses,
  emptyCommunity: EmptyCommunity,
  emptySearch: EmptySearch,
  emptyNotes: EmptyNotes,
  emptySaved: EmptySaved,
  emptyPrayer: EmptyPrayer,
  emptyNotifications: EmptyNotifications,
  emptyTasks: EmptyTasks,
  emptyServing: EmptyServing,
  emptyPurchases: EmptyPurchases,
  emptyChart: EmptyChart,
  emptyConnect: EmptyConnect,
  emptyReading: EmptyReading,
  emptyLive: EmptyLive,
  emptyPoints: EmptyPoints,
  emptyAds: EmptyAds,
  emptyReplies: EmptyReplies,
  emptyNewsletter: EmptyNewsletter,
  emptyCheckIn: EmptyCheckIn,
  emptyProducts: EmptyProducts,
  emptyWaiting: EmptyWaiting,
  helpSent: HelpSent,
  helpOffline: HelpOffline,
  helpServing: HelpServing,
  helpAllWell: HelpAllWell,
  emptyBookings: EmptyBookings,
  emptyTimes: EmptyTimes,
  emptyChurches: EmptyChurches,
  emptyMinisters: EmptyMinisters,
  successBooked: SuccessBooked,
  success: Success,
  error: ErrorArt,
  noAccess: NoAccess,
  teamCheck: TeamCheck,
  offline: Offline,
  notFound: NotFound,
  coverBlank: CoverBlank,
  coverMeetingNotes: CoverMeetingNotes,
  coverSermonNotes: CoverSermonNotes,
  coverPlan: CoverPlan,
  coverSignUp: CoverSignUp,
  coverPrayerRequest: CoverPrayerRequest,
  coverVolunteer: CoverVolunteer,
  coverAnnouncement: CoverAnnouncement,
  coverWeeklyUpdate: CoverWeeklyUpdate,
  coverEventInvite: CoverEventInvite,
  adAwareness: AdAwareness,
  adTraffic: AdTraffic,
  adEngagement: AdEngagement,
  adVideoViews: AdVideoViews,
  adLeadGeneration: AdLeadGeneration,
  adMessages: AdMessages,
  adConversions: AdConversions,
  adAppPromotion: AdAppPromotion,
  adObjective: AdObjective,
  ministryClosing: MinistryClosing,
  ministryLock: MinistryLock,
  ministryOpen: MinistryOpen,
  ministryWaiting: MinistryWaiting,
  ministryYours: MinistryYours,
} as const satisfies Record<string, ComponentType<{ id: string }>>;

export type IllustrationName = keyof typeof illustrations;
export const illustrationNames = Object.keys(illustrations) as IllustrationName[];
export const isIllustrationName = (value: unknown): value is IllustrationName => typeof value === "string" && Object.hasOwn(illustrations, value);

/** The pictures by where they are used, in the order the preview page shows them. Every name is in exactly one group. */
export const illustrationGroups = {
  empty: ["emptyList", "emptyPeople", "emptyFiles", "emptyEvents", "emptyMessages", "emptyGiving", "emptyCourses", "emptyCommunity", "emptySearch", "emptyNotes", "emptySaved", "emptyPrayer", "emptyNotifications", "emptyTasks", "emptyServing", "emptyPurchases", "emptyChart", "emptyConnect", "emptyReading", "emptyLive", "emptyPoints", "emptyAds", "emptyReplies", "emptyNewsletter", "emptyCheckIn", "emptyProducts", "emptyWaiting", "emptyBookings", "emptyTimes", "emptyChurches", "emptyMinisters"],
  status: ["success", "successBooked", "error", "noAccess", "teamCheck", "offline", "notFound"],
  docs: ["coverBlank", "coverMeetingNotes", "coverSermonNotes", "coverPlan"],
  forms: ["coverSignUp", "coverPrayerRequest", "coverVolunteer"],
  newsletter: ["coverAnnouncement", "coverWeeklyUpdate", "coverEventInvite"],
  ads: ["adAwareness", "adTraffic", "adEngagement", "adVideoViews", "adLeadGeneration", "adMessages", "adConversions", "adAppPromotion", "adObjective"],
  help: ["helpSent", "helpOffline", "helpServing", "helpAllWell"],
  closing: ["ministryClosing", "ministryLock", "ministryOpen", "ministryWaiting", "ministryYours"],
} as const satisfies Record<string, readonly IllustrationName[]>;
export type IllustrationGroup = keyof typeof illustrationGroups;
export const illustrationGroupEntries = Object.entries(illustrationGroups) as [IllustrationGroup, readonly IllustrationName[]][];
