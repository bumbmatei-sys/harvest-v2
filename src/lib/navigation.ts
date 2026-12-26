import { Activity, Clock, AlarmClock, AppWindow, ArrowLeftRight, BadgeDollarSign, Banknote, BookOpen, BookOpenCheck, Bookmark, Bot, Briefcase, Building, Building2, Calculator, Calendar, CalendarCheck, CalendarClock, CalendarDays, CalendarHeart, CalendarX2, ChartColumn, ChartLine, ChartNoAxesColumn, ChartNoAxesCombined, Church, CircleCheck, ClipboardCheck, ClipboardList, ClipboardPen, Cloud, Coins, Columns3, Compass, Contact, ContactRound, FileSpreadsheet, FileText, FileUp, Flag, GalleryVerticalEnd, Gift, Globe, GraduationCap, HandCoins, HandHeart, Handshake, HeartHandshake, History, Kanban, KeyRound, Landmark, LayoutDashboard, LayoutTemplate, Library, Link2, ListChecks, Mail, MailPlus, Megaphone, MessageCircleQuestion, MessageCircleReply, MessageSquareText, MessagesSquare, Newspaper, NotebookPen, Package, Palette, PiggyBank, Podcast, QrCode, Radio, ReceiptText, Repeat, ScanQrCode, ScrollText, Send, Settings, Share2, Sheet, ShieldCheck, ShoppingBag, SlidersHorizontal, Sparkles, Target, TextCursorInput, TicketPercent, UserCheck, UserCog, UserPlus, UserRound, UserRoundCheck, UserRoundPlus, UserRoundSearch, Users, UsersRound, Wallet, Waypoints, Workflow, Zap, type LucideIcon, ListMusic, Hourglass } from "lucide-react";
import { HomeIcon } from "./phone-icons";
import type { Audience } from "./audience";
import { can, type Permission } from "./permissions";
import { hasFeatureGrant, parseRoleToken, type AccessArea } from "./access-areas";
import type { DestinationId } from "./unified-navigation";

/** Message keys in `ComponentsAppShell` that the sidebar and breadcrumb may show. */
export type NavLabelKey = "waiting" | "communities" | "crm" | "workspace" | "settings" | "people" | "companies" | "pipelines" | "tasks" | "reports" | "imports" | "campaigns" | "followUp" | "files" | "crmFields" | "pipelineSettings" | "appearance" | "ministrySettings" | "profile"
  | "office" | "forms" | "mail" | "calendar" | "browser" | "documents" | "spreadsheets" | "giving" | "volunteers" | "services" | "livestream" | "churchProfile"
  | "connect" | "qrAndLinks" | "responses" | "events" | "ministers" | "churchRequests" | "navRequests" | "bookings"
  | "publishing" | "community" | "commerce" | "chat" | "composer" | "planner" | "socialAccounts" | "socialAnalytics" | "inbox" | "autoDm" | "articles" | "website" | "linkInBio" | "newsletter" | "discover" | "products" | "assistant"
  | "overview" | "donations" | "fundraising" | "pledges" | "donors" | "funds" | "givingPage" | "waysToGive" | "ledger" | "ledgerBudget" | "gifts" | "recurringGifts" | "givingImport" | "receiptSettings" | "ads" | "live" | "courses" | "coaching" | "coupons" | "newsletterCampaigns" | "newsletterAutomations" | "audience" | "signupForms" | "newsletterAnalytics" | "newsletterSender" | "readingPlans" | "websiteBuilder" | "ministryPage" | "referrals"
  | "modeOperations" | "modePublic" | "modeAssistant"
  | "volunteersRota" | "volunteersTeams" | "volunteersRequests" | "volunteersAvailability"
  | "phoneHome" | "phonePublish" | "phoneScheduled" | "phoneStore" | "phoneSocial" | "phoneSelling" | "phoneDashboard" | "phoneActivity" | "phoneYourAccess" | "phoneAnalytics"
  | "createGift" | "createNote" | "createMessage" | "createFollowUp" | "createReminder" | "createPersonalEvent" | "createPrayer" | "createNewMessage" | "createPersonal" | "createInvite" | "createQr" | "createTask" | "createDocument" | "createUpload" | "createEvent" | "createCampaign" | "createPerson" | "createOrganization" | "createPipeline" | "createForm" | "createFundraiser" | "createExpense"
  | "createSocialPost" | "createNewsletter" | "createAutomation" | "createArticle" | "createLinkInBio" | "createAdCampaign" | "createAutoDm" | "createCourse" | "createDigitalProduct" | "createCommunity"
  // Free (personal) app phone menu (M2, prototype freeNavs).
  | "phoneAll" | "phoneLibrary" | "phoneBible" | "phoneYourLibrary" | "phoneScripture" | "phoneGatherings" | "phoneYours" | "phoneLearning" | "phoneNotes"
  | "phoneResources" | "phoneDownloads" | "phoneRead" | "phonePlans" | "phoneBookmarks" | "phoneMyLearning" | "phoneUpcoming" | "phoneGoing" | "phonePast" | "createCommunityPost"
  // Unified navigation (founder direction #586/#587, 17 Dec 2026): the Manage destination and the section names the five destinations add.
  | "navSocialDashboard" | "navSocialAnalytics" | "navNewsletterDashboard" | "navNewsletterAnalytics" | "navManage" | "navToday" | "navMyTasks" | "navProjects" | "navConnections" | "navAll" | "navEmail" | "navTeam" | "navContent" | "navPages" | "navFinance" | "navFiles" | "navAutomations" | "navSections";
/** Shell modes (three-mode shell spec, 16 Nov 2026). The names are final. */
export type NavMode = "operations" | "public" | "assistant";
export const navModes: readonly NavMode[] = ["operations", "public", "assistant"];
/** `planned` entries are reserved for modules that are not built: never rendered, never linked. */
export type NavStatus = "live" | "planned";
/** The three groups today's single sidebar shows; the other ids belong to the per-mode sidebars of slice 2. */
export type LegacyNavGroupId = "crm" | "workspace" | "settings";
/**
 * `settings` is not a sidebar group any more: its entries stay in the registry (routes, breadcrumbs, mode) and are reached from the Settings pop-up.
 * `home` is phone-only: the Home tab's Overview section (Harvest Mobile M3); no desktop sidebar shows it. `yourAccess` and `storeAnalytics` are
 * phone-only too: the Store tab's Your access and Analytics sections (Harvest Mobile M8).
 */
export type NavGroupId = LegacyNavGroupId | "top" | "home" | "yourAccess" | "storeAnalytics" | "office" | "connect" | "giving" | "discover" | "publishing" | "newsletter" | "website" | "community" | "commerce" | "chat";
export type NavEntry = {
  id: string;
  /** Group inside the entry's mode (per-mode sidebar). */
  group: NavGroupId;
  /** Group in today's single sidebar; defaults to `group` when that is a legacy id. Removed with the old sidebar path. */
  legacyGroup?: LegacyNavGroupId;
  /** Position in today's single sidebar when it differs from the registry order (Tasks keeps its CRM slot there while it leads the Office group in the per-mode sidebar). */
  legacyRank?: number;
  /** Which shell mode owns the entry. Required, so a new module cannot forget it. */
  mode: NavMode;
  /** Omitted: live. */
  status?: NavStatus;
  label: NavLabelKey; icon: LucideIcon;
  /** Route below `/workspaces/{tenantId}`. */
  path: string;
  /** Sidebar active state; also selects the breadcrumb section. */
  match: (pathname: string) => boolean;
  /** Extra breadcrumb-only matches (legacy routes that do not highlight an item). */
  sectionMatch?: (pathname: string) => boolean;
  /** Omitted: every member sees it. The server still enforces access on every route. */
  permission?: Permission;
  /** Hidden from every menu while the viewer's features carry this flag (the ministry's People features); direct links still work. */
  offWhen?: NavFeature;
  /** Per-feature access: a plain link with no capability still hides from a collaborator without this area and from a guest. */
  area?: AccessArea;
  /** Never shown to a guest or a campaign guest, whose server side refuses the page. */
  noGuests?: boolean;
  /** Omitted: every audience, including an unspecified one. */
  audiences?: readonly Audience[];
  audienceLabels?: Partial<Record<Audience, NavLabelKey>>;
  /** Shown only when the server reports this feature as enabled (activation flags, ADR 0013 §11). */
  feature?: NavFeature;
  /**
   * Entries whose page replaces the whole sidebar with its own contextual panel (Inbox). The id of the entry the panel's back arrow returns to, so the
   * exit route lives in this registry and never in the page.
   */
  exitTo?: string;
  /** Harvest Mobile: a page only the phone menu lists (the desktop sidebars and mode switcher leave it out). */
  phoneOnly?: boolean;
  /** Only the unified menu lists it (the earlier phone menu and sidebars leave it out): the Volunteers views that live in the Volunteers dropdown. */
  unifiedOnly?: boolean;
  /**
   * Which screens list the entry. Omitted: both. "desktop": the desktop sidebar only (its top rows and mode groups); the phone menu and the phone drawer
   * leave it out. "phone": the phone menu and the phone drawer only. Lets one page keep its phone entry while the desktop sidebar points elsewhere.
   */
  screen?: "desktop" | "phone";
  /** Harvest Mobile: the page pill's label when it differs from the sidebar label (the prototype's "Scheduled" for the Planner). */
  phoneLabel?: NavLabelKey;
  /** Harvest Mobile: the page pill order inside its phone section (the prototype's order); entries without one follow, in registry order. */
  phoneRank?: number;
  /** The desktop sidebar's label when it differs from the registry label (the top row "Home" for the Home dashboard). */
  sidebarLabel?: NavLabelKey;
};
/** The one switch for ads (founder, 25 December 2026: after launch, hidden until then). Off: no menu entry, no "New ad", no search result, and ads addresses go to the Planner. */
export const adsVisible: boolean = false;
export type NavFeature = "communities" | "livestream" | "catalog" | "readingPlans" | "events" | "social" | "office" | "newsletter" | "newsletterAutomations" | "docs" | "linkInBio" | "blog" | "discover" | "giving" | "fundraising" | "churchReferrals" | "organizationsOff" | "pipelinesOff" | "ministers" | "churchRequests" | "ads" | "bookings";
export type NavItem = { id: string; label: NavLabelKey; icon: LucideIcon; href: string; active: boolean };
/** A `pinned` group is rendered without a header, above the other groups (Discover). */
export type NavGroup = { id: NavGroupId; label: NavLabelKey; icon?: LucideIcon; pinned?: boolean; items: NavItem[] };

const legacyGroups: readonly { id: LegacyNavGroupId; label: NavLabelKey }[] = [{ id: "crm", label: "crm" }, { id: "workspace", label: "workspace" }];
/** A pinned group has no header, so no header icon: its single row carries the icon. */
type GroupDef = { id: NavGroupId; label: NavLabelKey; icon?: LucideIcon; pinned?: boolean };
/**
 * Groups of each mode's sidebar, in display order (founder-approved structure of 20 Nov; docs/prd/public-mode-social-discover-navigation.md 2 and 2b).
 * Every group header has its own icon, unique across the registry (a unit test checks headers and rows together). Settings is not a group: it is a pop-up.
 */
export const groupsByMode: Record<NavMode, readonly GroupDef[]> = {
  operations: [{ id: "office", label: "office", icon: Briefcase }, { id: "crm", label: "people", icon: Contact }, { id: "connect", label: "connect", icon: QrCode }, { id: "workspace", label: "workspace", icon: Church }, { id: "giving", label: "giving", icon: HandCoins }],
  public: [{ id: "discover", label: "discover", pinned: true }, { id: "publishing", label: "publishing", icon: Share2 }, { id: "newsletter", label: "newsletter", icon: Send }, { id: "website", label: "website", icon: Globe }, { id: "community", label: "community", icon: Users }, { id: "commerce", label: "commerce", icon: GraduationCap }],
  assistant: [{ id: "chat", label: "chat", icon: Sparkles }],
};
const has = (part: string) => (pathname: string) => pathname.includes(part);
/** Anchored match for reserved routes: `/workspaces/{id}{path}` and anything below it. */
const under = (path: string) => (pathname: string) => new RegExp(`^/workspaces/[^/]+${path}(/|$)`).test(pathname);

const volunteerViews = /\/volunteers\?(?:.*&)?tab=(?:teams|requests|availability)(?:&|$)/;
export const navEntries: readonly NavEntry[] = [
  // Operations > People (the CRM).
  // People needs contact read access, which plain viewers lost before real data (#345); a CRM view grant keeps it. Viewers never see a dead link.
  { id: "people", area: "crm", group: "crm", mode: "operations", label: "people", icon: UsersRound, path: "/crm/people", match: (p) => p.includes("/crm/people") || p.includes("/crm/privacy-requests"), sectionMatch: has("/contacts"), permission: "contacts:read" },
  { id: "companies", area: "crm", group: "crm", mode: "operations", label: "companies", icon: Building, path: "/crm/companies", match: has("/crm/companies"), offWhen: "organizationsOff" },
  { id: "pipelines", area: "crm", group: "crm", mode: "operations", label: "pipelines", icon: Kanban, path: "/crm/pipelines", match: (p) => p.includes("/crm/pipelines") || p.includes("/crm/deals"), offWhen: "pipelinesOff" },
  // CRM reports: read-only aggregates; owners and admins see ministry totals, members their own work, viewers never see a dead link.
  { id: "crmReports", group: "crm", mode: "operations", label: "reports", icon: ChartColumn, path: "/crm/reports", match: has("/crm/reports"), permission: "crm:reports" },
  // CRM forms builder: owners and admins build forms that save people to the CRM.
  { id: "crmForms", group: "crm", mode: "operations", label: "forms", icon: TextCursorInput, path: "/crm/forms", match: has("/crm/forms"), permission: "crm:forms_manage" },
  // CRM-06: imports run for owners, admins and members; viewers never see a dead link.
  { id: "imports", group: "crm", mode: "operations", label: "imports", icon: FileUp, path: "/crm/imports", match: has("/crm/imports"), permission: "crm:import" },
  // Operations > Connect. Reserved entries (status planned) are never rendered or linked; their module's PR flips the status.
  // M4b (10 Dec 2026): every QR code and link across campaigns, read as each campaign's links are (campaigns:read; viewers read, organizers manage).
  { id: "connectLinks", area: "campaigns", group: "connect", mode: "operations", label: "qrAndLinks", icon: ScanQrCode, path: "/connect/links", match: under("/connect/links"), permission: "campaigns:read" },
  // M4b: response metadata across campaigns, owners and admins only (the audited read's rule, HC-DEC2); everyone else never sees a dead link.
  { id: "responses", group: "connect", mode: "operations", label: "responses", icon: ClipboardList, path: "/connect/responses", match: under("/connect/responses"), permission: "connect:privacy" },
  { id: "forms", group: "connect", mode: "operations", status: "planned", label: "forms", icon: ClipboardCheck, path: "/connect/forms", match: under("/connect/forms") },
  // Operations > Office (Storage, the former Files, moved here from the Ministry group; its legacy sidebar group stays Ministry).
  // Office Mail: each owner or admin's own mailbox. Hidden unless the server reports the Office screens open (never in production); the page takes over the sidebar (exitTo) like the social Inbox.
  { id: "mail", group: "office", mode: "operations", label: "mail", icon: Mail, path: "/mail", match: under("/mail"), permission: "office:mail", feature: "office", exitTo: "files" },
  // Office Calendar: each owner or admin's own calendar. Hidden unless the server reports the Office screens open (never in production).
  { id: "calendar", group: "office", mode: "operations", label: "calendar", icon: Calendar, path: "/calendar", match: under("/calendar"), permission: "office:calendar", feature: "office" },
  // Office Browser: tabs, an address bar and the person's own bookmarks; owners and admins (a collaborator with Office access). Hidden with the other Office screens (never in production).
  { id: "browser", group: "office", mode: "operations", label: "browser", icon: AppWindow, path: "/browser", match: under("/browser"), permission: "office:browser", feature: "office" },
  // Office Tasks (moved from CRM, 24 Nov): same route, data and permissions; the CRM person and deal pages keep their own tasks panels.
  { id: "tasks", area: "tasks", group: "office", legacyGroup: "crm", legacyRank: 2.5, mode: "operations", label: "tasks", icon: ListChecks, path: "/crm/tasks", match: has("/crm/tasks") },
  // Office Docs: every ministry role opens the list (viewers read); hidden unless the server reports Docs enabled (never in production).
  { id: "documents", group: "office", mode: "operations", label: "documents", icon: FileText, path: "/docs", match: under("/docs"), permission: "docs:read", feature: "docs" },
  { id: "spreadsheets", group: "office", mode: "operations", status: "planned", label: "spreadsheets", icon: Sheet, path: "/sheets", match: under("/sheets") },
  // Operations > Ministry.
  { id: "churchProfile", group: "workspace", mode: "operations", label: "ministryPage", icon: Landmark, path: "/church-profile", match: under("/church-profile"),
    // Owners and admins only, as the profile API: members:write is the owner/admin permission no collaborator grant reaches (not settings:write).
    // phoneRank after every other entry: Campaigns stays the phone Ministry section's landing page (and keeps its Create button); desktop order is unchanged.
    permission: "members:write", phoneRank: 2000,
    // "Your page" takes its place wherever that is on; where it is off (production today) this editor stays.
    offWhen: "linkInBio" },
  // U06: the ministers directory (public profiles; a verified church also sees "churches only" ones). Hidden unless the directory is open (never in production).
  { id: "ministers", group: "workspace", mode: "operations", label: "ministers", icon: UserRoundSearch, path: "/ministers", match: under("/ministers"), permission: "contacts:read", feature: "ministers" },
  // Volunteers (founder, 22 Dec 2026): only the people who assign others to serve (volunteers:manage). Everyone else sees only their own serving.
  { id: "volunteers", area: "volunteers", group: "workspace", mode: "operations", label: "volunteers", icon: UserCheck, path: "/volunteers", match: (pathname) => under("/volunteers")(pathname.split("?")[0]) && !volunteerViews.test(pathname), permission: "volunteers:manage",
    // phoneRank after Campaigns and Events: Campaigns stays the phone Ministry section's landing page (and keeps its Create button).
    phoneRank: 1999 },
  // The phone's Volunteers views (rota, teams, requests, availability) are pages of the Volunteers dropdown (founder, 18 Dec 2026: no second tab row). Phone only; the page tells them apart by ?tab=.
  { id: "volunteersTeams", area: "volunteers", group: "workspace", mode: "operations", label: "volunteersTeams", icon: UsersRound, path: "/volunteers?tab=teams", match: (pathname) => /\/volunteers\?(?:.*&)?tab=teams(?:&|$)/.test(pathname), permission: "volunteers:manage", phoneOnly: true, unifiedOnly: true },
  { id: "volunteersRequests", area: "volunteers", group: "workspace", mode: "operations", label: "volunteersRequests", icon: ArrowLeftRight, path: "/volunteers?tab=requests", match: (pathname) => /\/volunteers\?(?:.*&)?tab=requests(?:&|$)/.test(pathname), permission: "volunteers:manage", phoneOnly: true, unifiedOnly: true },
  { id: "volunteersAvailability", area: "volunteers", group: "workspace", mode: "operations", label: "volunteersAvailability", icon: CalendarX2, path: "/volunteers?tab=availability", match: (pathname) => /\/volunteers\?(?:.*&)?tab=availability(?:&|$)/.test(pathname), permission: "volunteers:manage", phoneOnly: true, unifiedOnly: true },
  // Service planning (U03-15): its own section, for whoever manages volunteers.
  { id: "services", area: "volunteers", group: "workspace", mode: "operations", label: "services", icon: ListMusic, path: "/services", match: under("/services"),
    // As the service tables' row rule: owners, admins and a collaborator with Volunteers = manage.
    permission: "volunteers:manage",
    // After Campaigns on the phone, as Volunteers is.
    phoneRank: 1999 },
  // Across the ministry's communities the person manages; hidden unless the server reports Live enabled (never in production).
  { id: "livestream", group: "workspace", mode: "operations", label: "livestream", icon: Radio, path: "/livestream", match: under("/livestream"), permission: "communities:manage", feature: "livestream" },
  { id: "campaigns", area: "campaigns", group: "workspace", mode: "operations", label: "campaigns", icon: Flag, path: "/campaigns", match: under("/campaigns") },
  // HC-13: the follow-up queue. Owners, admins and members open it (a member sees only the cases assigned to them); viewers never see a dead link.
  { id: "followUp", group: "connect", legacyGroup: "workspace", mode: "operations", label: "followUp", icon: Clock, path: "/connect/follow-up", match: has("/connect/follow-up"), permission: "followup:work" },
  // U07: everything the ministry asked that has no answer yet, whatever kind it is. A tab of Connections.
  { id: "waiting", group: "connect", mode: "operations", label: "waiting", icon: Hourglass, path: "/connect/waiting", match: under("/connect/waiting"), permission: "followup:work" },
  // HC-18: referrals between linked churches (received by liaisons, sent by referral staff); only while synthetic referrals are on (never in production).
  { id: "referrals", area: "connect", group: "connect", mode: "operations", label: "referrals", icon: Waypoints, path: "/connect/referrals", match: under("/connect/referrals"), permission: "followup:work", feature: "churchReferrals" },
  // Book a meeting: every member keeps their own times; hidden unless the booking screens are open (never in production).
  { id: "bookings", group: "workspace", mode: "operations", label: "bookings", icon: CalendarHeart, path: "/bookings", match: under("/bookings"), feature: "bookings", noGuests: true, phoneRank: 1999 },
  // C14: owners and admins; hidden unless the server reports Events enabled (never in production).
  { id: "events", group: "workspace", mode: "operations", label: "events", icon: CalendarCheck, path: "/events", match: under("/events"), permission: "communities:manage", feature: "events" },
  { id: "files", area: "office", group: "office", legacyGroup: "workspace", mode: "operations", label: "files", icon: Cloud, path: "/files", match: has("/files") },
  // Operations > Giving (its own group; all planned until the giving screens exist).
  { id: "givingOverview", group: "giving", mode: "operations", status: "planned", label: "overview", icon: LayoutDashboard, path: "/giving", match: under("/giving") },
  { id: "donations", group: "giving", mode: "operations", status: "planned", label: "donations", icon: Gift, path: "/giving/donations", match: under("/giving/donations") },
  // Fundraising pledge campaigns: owners, admins and Giving collaborators; hidden unless the server reports the module on (never in production).
  { id: "fundraising", group: "giving", mode: "operations", label: "fundraising", icon: PiggyBank, path: "/giving/fundraising", match: under("/giving/fundraising"), permission: "fundraising:read", feature: "fundraising" },
  // Income and expenses (founder, 5 Dec 2026: the ledger lives under Giving): the finance role (giving:record, owners and admins); off with fundraising.
  { id: "ledger", group: "giving", mode: "operations", label: "ledger", icon: ReceiptText, path: "/giving/ledger", match: (pathname) => /^\/workspaces\/[^/]+\/giving\/ledger\/?$/.test(pathname), permission: "giving:record", feature: "fundraising" },
  // Project budget (founder mockup, 18 Dec 2026): the second view of the same ledger, a page of the Finance section beside Finance.
  { id: "ledgerBudget", group: "giving", mode: "operations", label: "ledgerBudget", icon: Calculator, path: "/giving/ledger/budget", match: under("/giving/ledger/budget"), permission: "giving:record", feature: "fundraising" },
  // Manual giving (founder, 10 Dec 2026): general gifts with receipts, recurring gifts and the bank statement import. Owners and admins (giving:record); off with fundraising.
  { id: "gifts", group: "giving", mode: "operations", label: "gifts", icon: Coins, path: "/giving/gifts", match: under("/giving/gifts"), permission: "giving:record", feature: "fundraising" },
  { id: "recurringGifts", group: "giving", mode: "operations", label: "recurringGifts", icon: Repeat, path: "/giving/recurring", match: under("/giving/recurring"), permission: "giving:record", feature: "fundraising" },
  { id: "givingImport", group: "giving", mode: "operations", label: "givingImport", icon: FileSpreadsheet, path: "/giving/import", match: under("/giving/import"), permission: "giving:record", feature: "fundraising" },
  { id: "receiptSettings", group: "giving", mode: "operations", label: "receiptSettings", icon: ScrollText, path: "/giving/receipt-settings", match: under("/giving/receipt-settings"), permission: "giving:record", feature: "fundraising" },
  { id: "pledges", group: "giving", mode: "operations", label: "pledges", icon: Handshake, path: "/giving/pledges", match: under("/giving/pledges"), permission: "giving:read_donors", feature: "fundraising" },
  { id: "donors", group: "giving", mode: "operations", label: "donors", icon: UserRoundCheck, path: "/giving/donors", match: under("/giving/donors"), permission: "giving:read_donors", feature: "fundraising" },
  { id: "funds", group: "giving", mode: "operations", status: "planned", label: "funds", icon: Wallet, path: "/giving/funds", match: under("/giving/funds") },
  { id: "givingPage", group: "giving", mode: "operations", status: "planned", label: "givingPage", icon: BadgeDollarSign, path: "/giving/page", match: under("/giving/page") },
  // Ways to give (CW-10): the ministry's own giving accounts. Owners and admins; hidden unless the server reports Giving open (never in production).
  { id: "waysToGive", group: "giving", mode: "operations", label: "waysToGive", icon: Banknote, path: "/giving/ways-to-give", match: under("/giving/ways-to-give"), permission: "giving:manage", feature: "giving" },
  // Public > Discover (pinned above the groups) and Social media. Planner opens the page whose own tabs are Compose, Calendar and Queue.
  // Hidden unless the server reports unified Discover open (non-production gate, never in production). On the desktop (founder, 6 Dec 2026) every member
  // gets the browse page, the free app's Discover inside the ministry; owners and admins reach the ministry's own listings from its "Your listings" tab.
  // Phones are unchanged: their menu keeps the listings page for owners and admins (the entry `discover`).
  { id: "discoverBrowse", group: "discover", mode: "public", label: "discover", icon: Compass, path: "/discover", match: under("/discover"), feature: "discover", screen: "desktop" },
  { id: "discover", group: "discover", mode: "public", label: "discover", icon: Compass, path: "/discover/manage", match: under("/discover/manage"), permission: "catalog:manage", feature: "discover", screen: "phone" },
  { id: "content", group: "publishing", mode: "public", label: "navContent", icon: Megaphone, path: "/content", match: under("/content"), permission: "social:schedule", unifiedOnly: true },
  { id: "socialPublish", group: "publishing", mode: "public", label: "phonePublish", icon: Send, path: "/social/publish", match: under("/social/publish"), permission: "social:schedule", feature: "social", phoneOnly: true, phoneRank: 1 },
  // U06: contact and visit requests people sent this church (owners and admins). The shell shows the row only to a ministry that receives them.
  { id: "churchRequests", group: "publishing", mode: "public", label: "churchRequests", icon: MessageCircleQuestion, path: "/requests", match: under("/requests"), permission: "members:write", feature: "churchRequests" },
  { id: "planner", group: "publishing", mode: "public", label: "planner", icon: CalendarDays, path: "/social/planner", match: (pathname) => under("/social/planner")(pathname) || under("/social/compose")(pathname), permission: "social:schedule", feature: "social", phoneLabel: "phoneScheduled", phoneRank: 2 },
  { id: "inbox", group: "publishing", mode: "public", label: "inbox", icon: MessageSquareText, path: "/social/inbox", match: under("/social/inbox"), permission: "social:inbox", feature: "social", exitTo: "planner", phoneRank: 4 },
  { id: "autoDm", group: "publishing", mode: "public", label: "autoDm", icon: MessageCircleReply, path: "/social/auto-dm", match: under("/social/auto-dm"), permission: "social:auto_dm", feature: "social", phoneRank: 5 },
  { id: "ads", group: "publishing", mode: "public", label: "ads", icon: Target, path: "/social/ads", match: under("/social/ads"), permission: "ads:manage", feature: "ads", phoneRank: 6 },
  { id: "socialAnalytics", group: "publishing", mode: "public", label: "socialAnalytics", icon: ChartNoAxesCombined, path: "/social/analytics", match: under("/social/analytics"), permission: "social:analytics", feature: "social", phoneRank: 3 },
  // Harvest Mobile M7b: the Social Dashboard pill (phone only; desktop keeps Analytics in the sidebar). Like every section's Dashboard it is the first pill (resolvePhoneNavigation).
  { id: "socialDashboard", group: "publishing", mode: "public", label: "phoneDashboard", icon: LayoutDashboard, path: "/social/dashboard", match: under("/social/dashboard"), permission: "social:analytics", feature: "social", phoneOnly: true },
  // Public > Newsletter, Website.
  { id: "newsletterAnalytics", group: "newsletter", mode: "public", label: "newsletterAnalytics", icon: ChartLine, path: "/newsletter/analytics", match: under("/newsletter/analytics"), permission: "newsletter:analytics", feature: "newsletter" },
  // Harvest Mobile M7b: the Newsletter Dashboard pill (phone only; desktop keeps Analytics in the sidebar), first like every section Dashboard (resolvePhoneNavigation).
  { id: "newsletterDashboard", group: "newsletter", mode: "public", label: "phoneDashboard", icon: LayoutDashboard, path: "/newsletter/dashboard", match: under("/newsletter/dashboard"), permission: "newsletter:analytics", feature: "newsletter", phoneOnly: true },
  { id: "newsletterCampaigns", group: "newsletter", mode: "public", label: "newsletterCampaigns", icon: MailPlus, path: "/newsletter/campaigns", match: under("/newsletter/campaigns"), permission: "newsletter:campaigns", feature: "newsletter" },
  { id: "newsletterAutomations", group: "newsletter", mode: "public", label: "newsletterAutomations", icon: Zap, path: "/newsletter/automations", match: under("/newsletter/automations"), permission: "newsletter:campaigns", feature: "newsletterAutomations" },
  { id: "newsletterAudience", group: "newsletter", mode: "public", label: "audience", icon: ContactRound, path: "/newsletter/audience", match: under("/newsletter/audience"), permission: "newsletter:read", feature: "newsletter" },
  { id: "signupForms", group: "newsletter", mode: "public", label: "signupForms", icon: ClipboardPen, path: "/newsletter/forms", match: under("/newsletter/forms"), permission: "newsletter:manage", feature: "newsletter" },
  { id: "newsletterSender", group: "newsletter", mode: "public", label: "newsletterSender", icon: ShieldCheck, path: "/newsletter/sender", match: under("/newsletter/sender"), permission: "newsletter:delivery", feature: "newsletter" },
  // Publish > Pages (U05-06): the list of the ministry's public pages. Where "Your page" is off the Ministry page stays the section's first page.
  { id: "publishPages", group: "website", mode: "public", label: "navPages", icon: GalleryVerticalEnd, path: "/pages", match: under("/pages"), permission: "bio:manage", feature: "linkInBio" },
  // The Website tool's first screen on phones (founder's navigation reference): its three pages as rows. The desktop keeps them in the sidebar.
  { id: "websiteHub", group: "website", mode: "public", label: "website", icon: Globe, path: "/site", match: under("/site"), permission: "blog:manage", feature: "blog", phoneOnly: true,
    // Where "Your page" is on, Publish > Pages is that list, on phones too.
    offWhen: "linkInBio" },
  { id: "linkInBio", group: "website", mode: "public", label: "linkInBio", icon: Link2, path: "/link-in-bio", match: under("/link-in-bio"), permission: "bio:manage", feature: "linkInBio" },
  { id: "articles", group: "website", mode: "public", label: "articles", icon: Newspaper, path: "/blog", match: under("/blog"), permission: "blog:manage", feature: "blog" },
  { id: "website", group: "website", mode: "public", status: "planned", label: "websiteBuilder", icon: LayoutTemplate, path: "/website", match: under("/website") },
  // Public > Community. ADR 0013: every ministry role lists communities; owners/admins edit (enforced by the API). Hidden until activated.
  { id: "communities", group: "community", legacyGroup: "workspace", mode: "public", label: "communities", icon: MessagesSquare, path: "/communities", match: under("/communities"), permission: "communities:read", feature: "communities" },
  { id: "live", group: "community", mode: "public", status: "planned", label: "live", icon: Podcast, path: "/live", match: under("/live") },
  // Public > Courses and products (their own group: sold or given outside a community too).
  // Free courses and downloads: live only where the catalogue server is (feature "catalog"; off in production with it). Every role can read the list; the server gates authoring.
  { id: "courses", area: "catalog", group: "commerce", mode: "public", label: "courses", icon: BookOpen, path: "/courses", match: under("/courses"), feature: "catalog" },
  // Reading plans for the free app's Bible (U04-06): written here, approved by Harvest staff. Hidden where the Bible screens are off.
  { id: "readingPlans", area: "catalog", group: "commerce", mode: "public", label: "readingPlans", icon: BookOpenCheck, path: "/reading-plans", match: under("/reading-plans"), permission: "catalog:manage", feature: "readingPlans" },
  { id: "products", area: "catalog", group: "commerce", mode: "public", label: "products", icon: Package, path: "/products", match: under("/products"), feature: "catalog" },
  { id: "coaching", group: "commerce", mode: "public", status: "planned", label: "coaching", icon: CalendarClock, path: "/coaching", match: under("/coaching") },
  { id: "coupons", group: "commerce", mode: "public", status: "planned", label: "coupons", icon: TicketPercent, path: "/coupons", match: under("/coupons") },
  { id: "assistant", group: "chat", mode: "assistant", status: "planned", label: "assistant", icon: Bot, path: "/assistant", match: under("/assistant") },
  // Settings entries are not in the sidebar: the Settings pop-up (profile menu) links to their routes, and they keep their breadcrumb and mode.
  { id: "socialAccounts", group: "settings", mode: "operations", label: "socialAccounts", icon: UserCog, path: "/social/accounts", match: under("/social/accounts"), permission: "social:connect", feature: "social" },
  { id: "crmFields", area: "crm", group: "settings", mode: "operations", label: "crmFields", icon: SlidersHorizontal, path: "/crm/settings/fields", match: has("/crm/settings/fields") },
  { id: "pipelineSettings", area: "crm", group: "settings", mode: "operations", label: "pipelineSettings", icon: Workflow, path: "/crm/settings/pipelines", match: has("/crm/settings/pipelines"), offWhen: "pipelinesOff" },
  { id: "appearance", area: "settings", group: "settings", mode: "operations", label: "appearance", icon: Palette, path: "/appearance", match: (p) => p.endsWith("/appearance") },
  // Every member can open it; only owners and admins can change the ministry type (enforced by the API).
  { id: "ministrySettings", area: "settings", group: "settings", mode: "operations", label: "ministrySettings", icon: Settings, path: "/settings", match: (p) => p.endsWith("/settings") },
  // Phone Home > Overview (Harvest Mobile M3), last so the sidebar ranks above keep their indexes: the ministry home. Phone only (no sidebar group).
  // Every member opens it; each block on it checks its own module's read permission and switch, like the module's own pages.
  { id: "homeOverview", group: "home", mode: "operations", label: "phoneDashboard", sidebarLabel: "phoneHome", icon: LayoutDashboard, path: "/home", match: (p) => /^\/workspaces\/[^/]+\/home\/?$/.test(p) },
  // Home > Overview > Activity (M3b): the ministry activity feed, phone only like the Dashboard; each kind in it checks its own module's permission.
  { id: "homeActivity", group: "home", mode: "operations", label: "phoneActivity", icon: Activity, path: "/home/activity", match: under("/home/activity") },
  // Phone Store > Your access and Analytics (Harvest Mobile M8, founder approval of 10 Dec 2026; prototype store.js): phone only, like the Home overview.
  // Your access is the signed-in person's own communities, courses and downloads in this ministry (every member); the read checks the grants itself.
  { id: "storeAccess", group: "yourAccess", mode: "public", label: "phoneYourAccess", icon: KeyRound, path: "/store/access", match: under("/store/access"), feature: "catalog", phoneOnly: true },
  // Analytics: aggregate joins and enrolments for owners and admins (the read refuses everyone else); revenue, sales and customers wait for the provider.
  // Store > Selling > Dashboard (Harvest Mobile M22, founder approval of 11 Dec 2026; Eden 27 and 33): the seller's start steps and Tools grid, read from the
  // ministry page and the published products. Phone only; first in Selling like every section Dashboard. Owners and admins (catalog:manage).
  { id: "storeDashboard", group: "commerce", mode: "public", label: "phoneDashboard", icon: LayoutDashboard, path: "/store", match: (p) => /^\/workspaces\/[^/]+\/store\/?$/.test(p), permission: "catalog:manage", feature: "catalog", phoneOnly: true },
  { id: "storeAnalytics", group: "storeAnalytics", mode: "public", label: "phoneAnalytics", icon: ChartNoAxesColumn, path: "/store/analytics", match: under("/store/analytics"), permission: "catalog:manage", feature: "catalog", phoneOnly: true },
];

/** Whether a registry entry shows for this viewer (live, feature on, permitted, area and audience match): the menus' own rule, for pages that link to other entries. */
export const visibleTo = (entry: NavEntry, role: string | undefined, audience: Audience | null | undefined, features: readonly NavFeature[]) =>
  entry.status !== "planned" && (!entry.feature || features.includes(entry.feature)) && (!entry.offWhen || !features.includes(entry.offWhen)) && (!entry.permission || (role !== undefined && can(role, entry.permission))) && (!entry.area || role === undefined || hasFeatureGrant(role, entry.area, "view")) && (!entry.noGuests || role === undefined || !["guest", "campaign_guest"].includes(parseRoleToken(role).role)) && (!entry.audiences || (audience != null && entry.audiences.includes(audience)));
const labelFor = (entry: NavEntry, audience: Audience | null | undefined) => (audience && entry.audienceLabels?.[audience]) || entry.label;
/** `screen` (NavEntry): `phone` is the phone menu and the phone drawer (the sidebars' `keepTop` form); otherwise the desktop sidebar. */
const onScreen = (entry: NavEntry, phone: boolean) => entry.screen === undefined || entry.screen === (phone ? "phone" : "desktop");
type Viewer = { tenantId: string; role?: string; audience?: Audience | null; features?: readonly NavFeature[] };
const toItem = (entry: NavEntry, { tenantId, audience, pathname }: { tenantId: string; audience?: Audience | null; pathname: string }): NavItem => ({
  id: entry.id, label: labelFor(entry, audience), icon: entry.icon, href: `/workspaces/${tenantId}${entry.path}`, active: entry.match(pathname),
});

/**
 * Sidebar groups for one workspace member: every mode together in today's three groups (what AppShell renders until the switcher ships).
 * Presentation only: routes enforce their own permissions. Planned entries are never returned.
 */
export function resolveNavigation({ tenantId, role, audience, pathname, features = [] }: Viewer & { pathname: string }, entries: readonly NavEntry[] = navEntries): NavGroup[] {
  return legacyGroups.map((group) => ({
    ...group,
    items: entries.map((entry, index) => ({ entry, rank: entry.legacyRank ?? index })).filter(({ entry }) => !entry.phoneOnly && !entry.unifiedOnly && entry.screen !== "phone" && (entry.legacyGroup ?? entry.group) === group.id && visibleTo(entry, role, audience, features))
      .sort((a, b) => a.rank - b.rank).map(({ entry }) => toItem(entry, { tenantId, audience, pathname })),
  })).filter((group) => group.items.length > 0);
}

export type ModeResolution = {
  mode: NavMode;
  /** True when no entry owns the path (home, profile, unknown), so the mode came from the user's choice or the default. */
  neutral: boolean;
};
/**
 * Mode of the page. The entry that owns the path decides (planned entries included: a reserved route still belongs to its mode);
 * a manual `choice` applies only on neutral pages. Unknown paths fall back to `choice`, then `fallback` (Operations).
 */
export function resolveMode({ pathname, choice, fallback = "operations" }: { pathname: string; choice?: NavMode | null; fallback?: NavMode }, entries: readonly NavEntry[] = navEntries): ModeResolution {
  const entry = entries.find((item) => item.match(pathname) || item.sectionMatch?.(pathname));
  return entry ? { mode: entry.mode, neutral: false } : { mode: choice ?? fallback, neutral: true };
}

/** Which modes have at least one visible (live, permitted, audience-matching) entry; an empty mode is hidden from the switcher. */
export function modeAvailability({ role, audience, features = [], keepTop = false }: Omit<Viewer, "tenantId"> & { keepTop?: boolean }, entries: readonly NavEntry[] = navEntries): Record<NavMode, boolean> {
  // The Home overview and, on the desktop, the other top rows (resolveSidebarTop) show in every mode, so they never make a mode available on their own.
  const available = (mode: NavMode) => entries.some((entry) => !entry.unifiedOnly && entry.mode === mode && entry.group !== "home" && onScreen(entry, keepTop) && (keepTop || !sidebarTopEntryIds.includes(entry.id)) && visibleTo(entry, role, audience, features));
  return { operations: available("operations"), public: available("public"), assistant: available("assistant") };
}

/**
 * The desktop sidebar's top rows, under the Create button and above the work sections, in every mode (founder decision, 4 Dec 2026): Home,
 * Discover, Communities. Each keeps its own permission, feature and audience rules; the per-mode groups leave them out.
 */
export const sidebarTopEntryIds: readonly string[] = ["homeOverview", "discoverBrowse", "communities"];
/** The top rows for one viewer as a pinned group (no header), or null when none is visible. Presentation only: routes enforce their own access. */
export function resolveSidebarTop({ tenantId, role, audience, pathname, features = [] }: Viewer & { pathname: string }, entries: readonly NavEntry[] = navEntries): NavGroup | null {
  const items = sidebarTopEntryIds.flatMap((id) => entries.filter((entry) => entry.id === id && onScreen(entry, false) && visibleTo(entry, role, audience, features)))
    .map((entry) => ({ ...toItem(entry, { tenantId, audience, pathname }), ...(entry.sidebarLabel ? { label: entry.sidebarLabel } : {}) }));
  return items.length ? { id: "top", label: "phoneHome", pinned: true, items } : null;
}

/**
 * Per-mode sidebar: the groups of `mode` (default: the mode derived from the path, then `choice`), without the top rows (resolveSidebarTop) unless
 * `keepTop` (the phone drawer, which has no top rows, keeps Discover and Communities in their own groups).
 */
export function resolveModeNavigation({ tenantId, role, audience, pathname, features = [], mode, choice, keepTop = false }: Viewer & { pathname: string; mode?: NavMode; choice?: NavMode | null; keepTop?: boolean }, entries: readonly NavEntry[] = navEntries): ModeResolution & { groups: NavGroup[] } {
  const resolved: ModeResolution = mode ? { mode, neutral: false } : resolveMode({ pathname, choice }, entries);
  const groups = groupsByMode[resolved.mode].map((group) => ({
    ...group,
    items: entries.filter((entry) => !entry.phoneOnly && !entry.unifiedOnly && onScreen(entry, keepTop) && (keepTop || !sidebarTopEntryIds.includes(entry.id)) && entry.mode === resolved.mode && entry.group === group.id && visibleTo(entry, role, audience, features)).map((entry) => toItem(entry, { tenantId, audience, pathname })),
  })).filter((group) => group.items.length > 0);
  return { ...resolved, groups };
}

/**
 * Breadcrumb section label key for a path, or null when no live registry entry owns it. With `access`, also null when that viewer may not see
 * the entry, so a direct visit to a page outside the viewer's areas does not name it in the header (the page itself shows the access state).
 */
export function sectionLabel(pathname: string, audience?: Audience | null, entries: readonly NavEntry[] = navEntries, access?: { role?: string; features?: readonly NavFeature[] }): NavLabelKey | null {
  const entry = entries.find((item) => item.status !== "planned" && (item.match(pathname) || item.sectionMatch?.(pathname)));
  if (!entry || (access && !visibleTo(entry, access.role, audience, (access.features ?? []).filter((feature) => feature !== "organizationsOff" && feature !== "pipelinesOff")))) return null;
  return labelFor(entry, audience);
}

/**
 * C19: the ministry-side Points pages of one community. They sit below the `communities` entry (its `under("/communities")` match keeps the sidebar item, the
 * breadcrumb section and the phone section active), so they need no sidebar item of their own: a community id is not a static sidebar path. Every link to
 * them is built here, so a route change is one edit and the navigation tests cover it.
 */
export const communityPointsHref = (tenantId: string, communityId: string) => `/workspaces/${tenantId}/communities/${communityId}/points`;

/** Where a contextual sidebar's back arrow goes: the route and label key of the entry named by `exitTo`, or null when the entry has none. */
export function contextExit(tenantId: string, entryId: string, entries: readonly NavEntry[] = navEntries): { href: string; label: NavLabelKey } | null {
  const target = entries.find((entry) => entry.id === entries.find((item) => item.id === entryId)?.exitTo);
  return target ? { href: `/workspaces/${tenantId}${target.path}`, label: target.label } : null;
}

/**
 * Phone menu (Harvest Mobile M1, founder-approved 1 Dec 2026): bottom tabs, each holding registry groups as its sections. The tabs only regroup
 * what the registry already shows this viewer (same permissions, audiences and feature switches); a tab with nothing visible is left out.
 */
export type PhoneTabId = "home" | "people" | "assistant" | "publish" | "store";
/**
 * A tab's sections are the prototype's top pills (harvest-mobile `navs`, 3 Dec 2026): each has a short phone-only label and merges one or more
 * registry groups, in order. Desktop sidebar groups and labels are unchanged. Social holds Discover as a page, and Selling holds Communities.
 */
export type PhoneSectionDef = { id: string; label: NavLabelKey; groups: readonly NavGroupId[] };
export const phoneTabs: readonly { id: PhoneTabId; label: NavLabelKey; icon: LucideIcon; sections: readonly PhoneSectionDef[] }[] = [
  { id: "home", label: "phoneHome", icon: HomeIcon, sections: [{ id: "overview", label: "overview", groups: ["home"] }, { id: "office", label: "office", groups: ["office"] }, { id: "ministry", label: "workspace", groups: ["workspace"] }] },
  { id: "people", label: "people", icon: UsersRound, sections: [{ id: "crm", label: "crm", groups: ["crm"] }, { id: "connect", label: "connect", groups: ["connect"] }, { id: "giving", label: "giving", groups: ["giving"] }] },
  { id: "assistant", label: "modeAssistant", icon: Sparkles, sections: [{ id: "chat", label: "chat", groups: ["chat"] }] },
  { id: "publish", label: "phonePublish", icon: Send, sections: [{ id: "social", label: "phoneSocial", groups: ["publishing", "discover"] }, { id: "newsletter", label: "newsletter", groups: ["newsletter"] }, { id: "website", label: "website", groups: ["website"] }] },
  { id: "store", label: "phoneStore", icon: ShoppingBag, sections: [{ id: "selling", label: "phoneSelling", groups: ["commerce", "community"] },
    { id: "access", label: "phoneYourAccess", groups: ["yourAccess"] }, { id: "analytics", label: "phoneAnalytics", groups: ["storeAnalytics"] }] },
];
/**
 * The phone menu's + sheet (founder's prototype, 3 Dec 2026): everything this viewer can create, from any tab, grouped like the prototype. A kind
 * is listed only when it has a real create path today: its own create page, or its list page plus a create intent (`?create=<intent>`, which
 * opens that page's existing create dialog once; see use-create-intent.ts). Kinds with no create path yet (donation, pledge, fund, coupon,
 * coaching, membership, workshop, volunteer, livestream, spreadsheet, appointment, email, QR and link outside a campaign, single follow-up) stay out.
 */
export type PhoneCreateGroupId = "office" | "ministry" | "people" | "giving" | "publish" | "store" | "communityPost" | "personal";
/** Prototype order; `tab` is the bottom tab whose group comes first (Home puts Office first). */
export const phoneCreateGroups: readonly { id: PhoneCreateGroupId; label: NavLabelKey; tab?: PhoneTabId }[] = [
  { id: "office", label: "office", tab: "home" }, { id: "ministry", label: "workspace" }, { id: "people", label: "people", tab: "people" },
  { id: "giving", label: "giving" }, { id: "publish", label: "phonePublish", tab: "publish" }, { id: "store", label: "phoneStore", tab: "store" },
];
/** A capability, or `files:upload`: the Files rule (owners, admins and members upload; a collaborator's effective role there is viewer). */
export type CreateRule = Permission | "files:upload";
export const canCreate = (role: string, rule: CreateRule) => rule === "files:upload" ? ["owner", "admin", "member"].includes(role) : can(role, rule);
import type { QuickCreate, QuickKind } from "./quick-create";
export type PhoneCreateKind = {
  /** Opens this quick-create form in place (`src/lib/quick-create.ts`) instead of navigating to `path`. */
  quick?: QuickKind;
  id: string; group: PhoneCreateGroupId; label: NavLabelKey; icon: LucideIcon;
  /** The registry entry the create step belongs to: the kind shows only when the viewer can see it (role, area, audience, feature, not planned). */
  entryId: string;
  /** Route below `/workspaces/{tenantId}`. */
  path: string;
  /** Value of `?create=` that opens the list page's own create dialog; omitted for a dedicated create page. */
  intent?: string;
  /** The check the create page or dialog itself makes, so no pill opens the no-access page. */
  permission: CreateRule;
};
export const phoneCreateKinds: readonly PhoneCreateKind[] = [
  { id: "task", group: "office", label: "createTask", icon: ListChecks, entryId: "tasks", path: "/crm/tasks", intent: "task", permission: "tasks:write", quick: "task" },
  { id: "document", group: "office", label: "createDocument", icon: FileText, entryId: "documents", path: "/docs", intent: "document", permission: "docs:write", quick: "document" },
  { id: "upload", group: "office", label: "createUpload", icon: FileUp, entryId: "files", path: "/files", intent: "upload", permission: "files:upload" },
  { id: "event", group: "ministry", label: "createEvent", icon: Calendar, entryId: "events", path: "/events/new", permission: "communities:manage", quick: "event" },
  { id: "campaign", group: "ministry", label: "createCampaign", icon: Flag, entryId: "campaigns", path: "/campaigns/new", permission: "campaigns:write", quick: "project" },
  { id: "person", group: "people", label: "createPerson", icon: UserRoundPlus, entryId: "people", path: "/crm/people", intent: "person", permission: "contacts:write", quick: "person" },
  { id: "organization", group: "people", label: "createOrganization", icon: Building2, entryId: "companies", path: "/crm/companies", intent: "organization", permission: "companies:write" },
  { id: "pipeline", group: "people", label: "createPipeline", icon: Columns3, entryId: "pipelineSettings", path: "/crm/settings/pipelines", intent: "pipeline", permission: "crm:pipelines_write" },
  { id: "form", group: "people", label: "createForm", icon: TextCursorInput, entryId: "crmForms", path: "/crm/forms/new", permission: "crm:forms_manage" },
  { id: "fundraiser", group: "giving", label: "createFundraiser", icon: PiggyBank, entryId: "fundraising", path: "/giving/fundraising", intent: "fundraiser", permission: "fundraising:manage", quick: "fundraiser" },
  { id: "expense", group: "giving", label: "createExpense", icon: ReceiptText, entryId: "ledger", path: "/giving/ledger", intent: "expense", permission: "giving:record", quick: "expense" },
  { id: "socialPost", group: "publish", label: "createSocialPost", icon: Send, entryId: "planner", path: "/social/compose", permission: "social:schedule" },
  { id: "newsletter", group: "publish", label: "createNewsletter", icon: MailPlus, entryId: "newsletterCampaigns", path: "/newsletter/campaigns", intent: "newsletter", permission: "newsletter:campaigns" },
  { id: "automation", group: "publish", label: "createAutomation", icon: Zap, entryId: "newsletterAutomations", path: "/newsletter/automations", intent: "automation", permission: "newsletter:campaigns" },
  { id: "article", group: "publish", label: "createArticle", icon: Newspaper, entryId: "articles", path: "/blog", intent: "article", permission: "blog:manage" },
  // One page per ministry, created empty the first time an owner or admin opens it.
  { id: "linkInBio", group: "publish", label: "createLinkInBio", icon: Link2, entryId: "linkInBio", path: "/link-in-bio", permission: "bio:manage" },
  { id: "adCampaign", group: "publish", label: "createAdCampaign", icon: Target, entryId: "ads", path: "/social/ads/new", permission: "ads:manage" },
  { id: "autoDm", group: "publish", label: "createAutoDm", icon: MessageCircleReply, entryId: "autoDm", path: "/social/auto-dm/new", permission: "social:auto_dm" },
  { id: "course", group: "store", label: "createCourse", icon: BookOpen, entryId: "courses", path: "/products/new/course", permission: "catalog:manage", quick: "course" },
  { id: "digitalProduct", group: "store", label: "createDigitalProduct", icon: Package, entryId: "products", path: "/products/new/download", permission: "catalog:manage" },
  { id: "community", group: "store", label: "createCommunity", icon: MessagesSquare, entryId: "communities", path: "/communities", intent: "community", permission: "communities:manage", quick: "community" },
];
/**
 * The phone Create sheet's rows that have no create flow of their own yet (navigation reference, 20 Dec 2026): each opens the closest real screen (Gift: the gifts list; Note: a
 * new document; Message: the social inbox; Follow-up: the follow-up queue). They are kept apart from `phoneCreateKinds` (the desktop menu and the Home quick actions list that one).
 */
export const phoneOnlyCreateKinds: readonly PhoneCreateKind[] = [
  { id: "gift", group: "giving", label: "createGift", icon: Coins, entryId: "gifts", path: "/giving/gifts", permission: "giving:record", quick: "gift" },
  { id: "note", group: "office", label: "createNote", icon: NotebookPen, entryId: "documents", path: "/docs", intent: "document", permission: "docs:write", quick: "note" },
  { id: "followUp", group: "people", label: "createFollowUp", icon: Clock, entryId: "tasks", path: "/crm/tasks", permission: "tasks:write", quick: "followUp" },
  { id: "reminder", group: "office", label: "createReminder", icon: AlarmClock, entryId: "tasks", path: "/crm/tasks", permission: "tasks:write", quick: "reminder" },
  { id: "invite", group: "people", label: "createInvite", icon: UserPlus, entryId: "people", path: "/crm/people", permission: "members:write", quick: "invite" },
  { id: "qr", group: "people", label: "createQr", icon: QrCode, entryId: "connectLinks", path: "/connect/links", permission: "campaigns:write", quick: "qr" },
];
/** The phone-only rows this viewer may use, by group (same visibility and permission rules as `resolvePhoneCreate`). */
export function resolvePhoneOnlyCreate({ tenantId, role, visible }: { tenantId: string; role?: string; visible: readonly NavEntry[] }): PhoneCreateGroup[] {
  if (role === undefined) return [];
  return phoneCreateGroups.map((group) => ({
    id: group.id, label: group.label,
    items: phoneOnlyCreateKinds.flatMap((kind, index): PhoneCreateItem[] => kind.group === group.id && visible.some((entry) => entry.id === kind.entryId) && canCreate(role, kind.permission)
      ? [{ id: kind.id, label: kind.label, icon: kind.icon, href: `/workspaces/${tenantId}${kind.path}${kind.intent ? `?create=${kind.intent}` : ""}`, active: false, ...(kind.quick ? { quick: { kind: kind.quick, tenantId, ...(kind.quick === "note" ? { canLinkPerson: canCreate(role, "notes:write") } : {}), ...(kind.quick === "event" ? { canLinkProject: canCreate(role, "campaigns:write") } : {}) } } : {}), tone: (index % 4) as PhoneCreateTone }] : []),
  })).filter((group) => group.items.length > 0);
}
/**
 * New message (navigation reference): a private message to a member of one of the viewer's communities, through the communities' own direct messages. The row exists only
 * when the viewer has such a community (chat on, direct messages open); otherwise there is nothing to start and the row is left out. Added to the phone-only rows.
 */
export function withMessageCreate(groups: readonly PhoneCreateGroup[], tenantId: string, communities: readonly { slug: string; name: string }[]): PhoneCreateGroup[] {
  if (!communities.length) return [...groups];
  const item: PhoneCreateItem = { id: "message", label: "createMessage", icon: MessageSquareText, href: `/workspaces/${tenantId}/communities`, active: false, quick: { kind: "message", tenantId, communities }, tone: 0 };
  const publish = groups.find((group) => group.id === "publish");
  if (publish) return groups.map((group) => group === publish ? { ...group, items: [...group.items, item] } : group);
  const base = phoneCreateGroups.find((group) => group.id === "publish")!;
  return [...groups, { id: base.id, label: base.label, items: [item] }];
}
/** Icon tint, cycling through the theme's series colours like the prototype (sage, blue, violet, sand) by the kind's place in the full list. */
export type PhoneCreateTone = 0 | 1 | 2 | 3;
/** `text` is an already written name (a community's own name) shown instead of the `label` message. */
export type PhoneCreateItem = NavItem & { tone: PhoneCreateTone; text?: string; /** Set on the rows that open a quick-create form in place. */ quick?: QuickCreate };
export type PhoneCreateGroup = { id: PhoneCreateGroupId; label: NavLabelKey; items: PhoneCreateItem[] };
/** The + sheet for one viewer: visible kinds by group, the current tab's group first, then prototype order; empty groups left out. */
export function resolvePhoneCreate({ tenantId, role, visible, tab }: { tenantId: string; role?: string; visible: readonly NavEntry[]; tab: PhoneTabId | null }): PhoneCreateGroup[] {
  if (role === undefined) return [];
  const groups = phoneCreateGroups.map((group) => ({
    id: group.id, label: group.label, first: group.tab !== undefined && group.tab === tab,
    items: phoneCreateKinds.flatMap((kind, index): PhoneCreateItem[] => kind.group === group.id && visible.some((entry) => entry.id === kind.entryId) && canCreate(role, kind.permission)
      ? [{ id: kind.id, label: kind.label, icon: kind.icon, href: `/workspaces/${tenantId}${kind.path}${kind.intent ? `?create=${kind.intent}` : ""}`, active: false, ...(kind.quick ? { quick: { kind: kind.quick, tenantId, ...(kind.quick === "event" ? { canLinkProject: canCreate(role, "campaigns:write") } : {}) } } : {}), tone: (index % 4) as PhoneCreateTone }] : []),
  })).filter((group) => group.items.length > 0);
  return [...groups.filter((group) => group.first), ...groups.filter((group) => !group.first)].map(({ id, label, items }) => ({ id, label, items }));
}
/** Search in the + sheet: an item matches when its group name and label together contain the query (case-insensitive), like the prototype. */
export function filterPhoneCreate(groups: readonly PhoneCreateGroup[], query: string, label: (key: NavLabelKey) => string): PhoneCreateGroup[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (!wanted) return [...groups];
  return groups.map((group) => ({ ...group, items: group.items.filter((item) => `${label(group.label)} ${item.text ?? label(item.label)}`.toLocaleLowerCase().includes(wanted)) })).filter((group) => group.items.length > 0);
}
/** One section of the phone header's search sheet: its pages that match the query. */
export type PhoneSearchGroup = { id: string; label: NavLabelKey; items: NavItem[] };
/** Every page in the phone menu, grouped by section, matched by tab, section and page name (the phone header's search). An empty query lists them all. */
export function filterPhoneSearch(tabs: readonly PhoneTab[], query: string, label: (key: NavLabelKey) => string): PhoneSearchGroup[] {
  const wanted = query.trim().toLocaleLowerCase();
  return tabs.flatMap((tab) => tab.sections.map((section) => ({ id: section.id, label: section.label,
    items: section.items.filter((item) => !wanted || `${label(tab.label)} ${label(section.label)} ${label(item.label)}`.toLocaleLowerCase().includes(wanted)) })))
    .filter((group) => group.items.length > 0);
}
export type PhoneSection = { id: string; label: NavLabelKey; icon?: LucideIcon; items: NavItem[]; href: string; active: boolean; /** The page the page menu draws a divider before (unified menu). */ toolsFrom?: string };
export type PhoneTab = { id: PhoneTabId | FreeTabId | DestinationId; label: NavLabelKey; icon: LucideIcon; sections: PhoneSection[]; href: string; active: boolean };
/**
 * `landing` is true on the open section's own home page (its first page, `section.href`: the Overview dashboard, and for now the first page of
 * Office and of Ministry, which have no dashboard of their own yet). Founder decision of 4 Dec 2026: the floating + shows only on the Home tab's
 * section home pages.
 */
export type PhoneNavigation = { tabs: PhoneTab[]; tab: PhoneTab | null; section: PhoneSection | null; create: PhoneCreateGroup[]; dock: boolean; landing: boolean;
  /** false (the unified menu): the dock draws no page pill row; a section's other pages are the page title's dropdown instead. Omitted: the earlier row. */ pagePills?: false;
  /** The free app decides where its + shows itself (`freeCreateEligible`); when set, the ministry rule (Home tab section home pages) does not apply. */ createHere?: boolean;
  /** Phone-only Create rows that open the closest existing screen (`resolvePhoneOnlyCreate`); the phone Create sheet appends them to `create`. */ createExtra?: PhoneCreateGroup[] };
/**
 * The dock's row above the bottom tabs (founder, 11 Dec 2026): the open section's page pills only when the person has more than one page there (a
 * single pill is no choice, so the row is not drawn), and the + button on the Home tab's section home pages. Ministry and personal apps alike.
 */
export function phoneDockRow(nav: Pick<PhoneNavigation, "section" | "create" | "landing" | "tab" | "createHere" | "pagePills">): { pills: PhoneSection | null; create: boolean } {
  const create = nav.create.length > 0 && (nav.createHere ?? (nav.landing && nav.tab?.id === "home"));
  return { pills: nav.pagePills !== false && nav.section && nav.section.items.length > 1 ? nav.section : null, create };
}
/** The open section's current page when it is not the section's home page, else null. */
export const phoneSectionPage = (section: PhoneSection) => section.active ? section.items.find((item) => item.active && item.href !== section.href) ?? null : null;
const groupDefs = new Map(Object.values(groupsByMode).flat().map((group) => [group.id, group]));
/**
 * The phone menu for one viewer and page. `dock` is true only on a section's own list page (a registry entry's path exactly), so detail, editor
 * and create pages keep their own bottom bars. The social Inbox and Office Mail take over the desktop sidebar but keep the dock, as in the prototype.
 */
export function resolvePhoneNavigation({ tenantId, role, audience, pathname, features = [] }: Viewer & { pathname: string }, entries: readonly NavEntry[] = navEntries): PhoneNavigation {
  const visible = entries.filter((entry) => !entry.unifiedOnly && onScreen(entry, true) && visibleTo(entry, role, audience, features));
  const tabs = phoneTabs.map((tab) => {
    const sections = tab.sections.map((sectionDef): PhoneSection | null => {
      const inGroup = sectionDef.groups.flatMap((groupId) => visible.filter((entry) => entry.group === groupId))
        // A section's Dashboard (label phoneDashboard) is always its first pill (founder, 11 Dec 2026), whatever its phoneRank; the rest follow phoneRank, then registry order.
        .map((entry, index) => ({ entry, rank: entry.label === "phoneDashboard" ? -1 : entry.phoneRank ?? 1000 + index })).sort((a, b) => a.rank - b.rank).map(({ entry }) => entry);
      const items = inGroup.map((entry) => ({ ...toItem(entry, { tenantId, audience, pathname }), ...(entry.phoneLabel ? { label: entry.phoneLabel } : {}) }));
      const def = sectionDef.groups.map((groupId) => groupDefs.get(groupId)).find((item) => item?.icon);
      if (!items.length) return null;
      // A section opens on its first page that keeps the phone menu (Mail and Inbox take over the whole screen).
      const landing = inGroup.findIndex((entry) => !entry.exitTo);
      return { id: sectionDef.id, label: sectionDef.label, icon: def?.icon, items, href: items[Math.max(landing, 0)].href, active: items.some((item) => item.active) };
    }).filter((section): section is PhoneSection => section !== null);
    return { id: tab.id, label: tab.label, icon: tab.icon, sections, href: sections[0]?.href ?? "", active: sections.some((section) => section.active) };
  }).filter((tab) => tab.sections.length > 0);
  const tab = tabs.find((item) => item.active) ?? null;
  const section = tab?.sections.find((item) => item.active) ?? null;
  const current = visible.find((entry) => `/workspaces/${tenantId}${entry.path}` === pathname);
  const create = resolvePhoneCreate({ tenantId, role, visible, tab: tab?.id ?? null });
  // The social Inbox and Office Mail keep the dock on phones (founder's prototype: the page pills with Inbox or Mail active); their desktop sidebar takeover does not apply there.
  return { tabs, tab, section, create, dock: current !== undefined && (!current.exitTo || current.id === "inbox" || current.id === "mail") && tab !== null,
    landing: section !== null && pathname === section.href };
}

/**
 * Free (personal) app phone menu (Harvest Mobile M2, founder 4 Dec 2026; prototype harvest-mobile store.js `freeNavs`): five bottom tabs, each with
 * its top pills (sections) and dock pills (pages). The same M1 pieces draw it (tab bar, section pills, page pills, search sheet); only this
 * definition differs. A page with `href: null` is not built yet: its tab opens the shared Coming soon screen and the search sheet leaves it out.
 * Pages under /account need a signed-in person, so a visitor's link goes to sign-in first. The + button (FA-3) lists only what a free account can
 * create today: a post in a joined community that lets them post (`freeCreateGroups`). The prototype's other personal kinds (note, prayer request,
 * bookmark) have no create path in Harvest yet and stay out.
 */
export type FreeTabId = "home" | "discover" | "library" | "bible" | "events";
export type FreePageDef = { id: string; label: NavLabelKey; icon: LucideIcon; href: string | null };
export type FreeSectionDef = { id: string; label: NavLabelKey; /** Drawn in the bottom tab's hold menu (prototype: Overview a house, Communities people). */ icon?: LucideIcon; pages: readonly FreePageDef[] };
export type FreeDiscoverPage = "all" | "community" | "course" | "product" | "event";
/** `event` is given only where public events can be searched; the Events page joins the others then. */
export type FreeDiscoverLinks = { hrefs: Record<Exclude<FreeDiscoverPage, "event">, string> & { event?: string }; active: FreeDiscoverPage };
export const freeTabs: readonly { id: FreeTabId; label: NavLabelKey; icon: LucideIcon; sections: readonly FreeSectionDef[] }[] = [
  { id: "home", label: "phoneHome", icon: HomeIcon, sections: [
    // FA-8: Activity is assembled from the person's own notes, course progress and memberships (`personalActivity`).
    { id: "overview", label: "overview", icon: HomeIcon, pages: [{ id: "dashboard", label: "phoneDashboard", icon: LayoutDashboard, href: "/account/welcome" },
      { id: "activity", label: "phoneActivity", icon: Activity, href: "/account/activity" }] },
    { id: "communities", label: "communities", icon: UsersRound, pages: [{ id: "yours", label: "phoneYours", icon: MessagesSquare, href: "/account/communities" }, { id: "discoverCommunities", label: "discover", icon: Compass, href: "/discover?type=community" }] },
  ] },
  // The prototype's section is "Browse"; Harvest labels it Discover (founder, 4 Dec 2026).
  { id: "discover", label: "discover", icon: Compass, sections: [{ id: "browse", label: "discover", pages: [
    // The order is Discover's own (`discoverOrder`), after All.
    { id: "all", label: "phoneAll", icon: LayoutDashboard, href: "/discover" }, { id: "course", label: "courses", icon: BookOpen, href: "/discover?type=course" },
    { id: "community", label: "communities", icon: MessagesSquare, href: "/discover?type=community" }, { id: "product", label: "products", icon: Package, href: "/discover?type=product" },
  ] }] },
  { id: "library", label: "phoneLibrary", icon: Library, sections: [{ id: "myLibrary", label: "phoneYourLibrary", pages: [
    { id: "learning", label: "phoneLearning", icon: GraduationCap, href: "/account/learning" }, { id: "notes", label: "phoneNotes", icon: FileText, href: "/account/notes" },
    { id: "resources", label: "phoneResources", icon: Package, href: "/account/resources" },
  ] }] },
  { id: "bible", label: "phoneBible", icon: BookOpen, sections: [{ id: "scripture", label: "phoneScripture", pages: [
    // Bible reader screens (founder, 12 Dec 2026): Read is public (the text is not personal); Saved verses need a signed-in person. Plans lists approved reading plans.
    { id: "read", label: "phoneRead", icon: BookOpen, href: "/bible" }, { id: "plans", label: "phonePlans", icon: CalendarDays, href: "/bible/plans" }, { id: "bookmarks", label: "phoneBookmarks", icon: Bookmark, href: "/account/bible/saved" },
  ] }] },
  { id: "events", label: "events", icon: CalendarCheck, sections: [{ id: "gatherings", label: "phoneGatherings", pages: [
    { id: "upcoming", label: "phoneUpcoming", icon: CalendarCheck, href: "/account/events" }, { id: "going", label: "phoneGoing", icon: CircleCheck, href: "/account/events?view=going" },
    { id: "past", label: "phonePast", icon: History, href: "/account/events?view=past" },
  ] }] },
];
/**
 * The desktop navigation of the signed-in member shell, as data in one place (the sidebar draws it; a new sidebar can read the same list): everything
 * the phone's dock and app grid reach (founder, 22 Dec 2026: the desktop follows the phone), with the profile pinned at the bottom. A `gate` names the
 * deployment switch that must be open (`personalAppGates`); `serving` shows only for a person with a shift. A `null` href has no page yet and is shown
 * disabled (coming soon), never invented.
 */
export type FreeRailId = FreeTabId | "communities" | "activity" | "profile" | "connect" | "learning" | "notes" | "saved" | "prayer" | "churches" | "calendar" | "serving" | "settings";
export type FreeRailItem = { id: FreeRailId; label: NavLabelKey | `phoneApps.${"connect" | "learning" | "notes" | "saved" | "prayer" | "churches" | "calendar" | "serving" | "settings"}`; icon: LucideIcon; href: string | null; /** Other addresses that mark this entry. */ also?: readonly string[]; /** Pinned to the bottom. */ end?: true; gate?: "connect" | "saved" | "churches" | "communities" | "tools" | "serving" };
export const freeRail: readonly FreeRailItem[] = [
  { id: "home", label: "phoneHome", icon: HomeIcon, href: "/account/welcome" },
  // Phones reach Activity through Home's page pills; desktop has no pills, so it has its own entry.
  { id: "activity", label: "phoneActivity", icon: Activity, href: "/account/activity" },
  { id: "discover", label: "discover", icon: Compass, href: "/discover" },
  // Chats and Communities are one entry with two chips (founder, 23 Dec 2026).
  { id: "connect", label: "phoneApps.connect", icon: MessageSquareText, href: "/account/connect", also: ["/account/communities"], gate: "connect" },
  { id: "bible", label: "phoneBible", icon: BookOpen, href: "/bible" },
  // Courses and resources are one entry with two chips (founder, 22 Dec 2026); /account/library opens the right one.
  { id: "library", label: "phoneLibrary", icon: Library, href: "/account/library", also: ["/account/learning", "/account/resources"], gate: "tools" },
  { id: "notes", label: "phoneApps.notes", icon: NotebookPen, href: "/account/notes", gate: "tools" },
  // The calendar and the events are one entry with the chips All and Events.
  { id: "calendar", label: "phoneApps.calendar", icon: Calendar, href: "/account/calendar", also: ["/account/events"] },
  { id: "prayer", label: "phoneApps.prayer", icon: HeartHandshake, href: "/account/prayer", gate: "tools" },
  { id: "churches", label: "phoneApps.churches", icon: Church, href: "/account/churches", also: ["/account/ministers"], gate: "churches" },
  { id: "serving", label: "phoneApps.serving", icon: HandHeart, href: "/account/serving", gate: "serving" },
  // Saved and Settings are rows on the profile page.
  { id: "profile", label: "profile", icon: UserRound, href: "/account/profile", also: ["/account/saved", "/account/preferences"], end: true },
];
export const freeTabIds: readonly FreeTabId[] = freeTabs.map((tab) => tab.id);
/** The shared screen of a tab that is not built yet. */
export const freeComingSoonHref = (tab: FreeTabId) => `/coming-soon/${tab}`;
const signInFirst = (href: string) => `/sign-in?next=${encodeURIComponent(href)}`;
/**
 * The free app's phone menu for one screen. `discover` gives the Discover pills' links (the open search with each type, so the page URL stays the
 * state) and the open type. `search` is the same tabs with only built pages, for the header's search sheet.
 */
export function resolveFreePhoneNavigation({ tab: current, page: currentPage, signedIn, discover, create: options, unified = true, tools = true }: { tab: FreeTabId; page?: string; signedIn: boolean; /** false: the Notes screen is closed here, so no menu or search lists it. */ tools?: boolean; /** false (HARVEST_UNIFIED_NAV=disabled): the earlier menu with the dock page pills. */ unified?: boolean;
  discover?: FreeDiscoverLinks; create?: FreeCreateOptions }): { nav: PhoneNavigation; search: PhoneTab[] } {
  const build = (builtOnly: boolean) => freeTabs.map((tab): PhoneTab => {
    const open = tab.id === current;
    const sections = tab.sections.map((sectionDef, sectionIndex): PhoneSection => {
      const events = tab.id === "discover" && discover?.hrefs.event ? [{ id: "event", label: "events" as const, icon: CalendarCheck, href: discover.hrefs.event }] : [];
      const pages = [...sectionDef.pages, ...events].filter((page) => (!builtOnly || page.href !== null) && (tools || page.id !== "notes"));
      const items = pages.map((page, pageIndex): NavItem => {
        const raw = tab.id === "discover" && discover ? discover.hrefs[page.id as FreeDiscoverPage]! : page.href ?? freeComingSoonHref(tab.id);
        const href = !signedIn && raw.startsWith("/account/") ? signInFirst(raw) : raw;
        const active = open && (tab.id === "discover" && discover ? discover.active === page.id : currentPage ? currentPage === page.id : sectionIndex === 0 && pageIndex === 0);
        return { id: page.id, label: page.label, icon: page.icon, href, active };
      });
      return { id: sectionDef.id, label: sectionDef.label, ...(sectionDef.icon ? { icon: sectionDef.icon } : {}), items, href: items[0]?.href ?? freeComingSoonHref(tab.id), active: items.some((item) => item.active) };
    }).filter((section) => !builtOnly || section.items.length > 0);
    return { id: tab.id, label: tab.label, icon: tab.icon, sections, href: sections[0]?.href ?? freeComingSoonHref(tab.id), active: open };
  });
  const tabs = build(false), tab = tabs.find((item) => item.active) ?? null;
  const section = tab?.sections.find((item) => item.active) ?? null;
  // Where Notes, Prayer and Calendar are closed, the + offers none of their forms.
  const own = personalCreateGroup(options?.message), mine = tools ? own : { ...own, items: own.items.filter((item) => item.id === "newMessage") };
  const create = !signedIn ? [] : unified ? [...(mine.items.length ? [mine] : []), ...freeCreateGroups(options ?? { communities: [] })]
    : options && freeCreateEligible(tab, section) ? freeCreateGroups(options) : [];
  return { nav: { tabs, tab, section, create, ...(unified ? { pagePills: false as const } : {}), dock: true, landing: section !== null && phoneSectionPage(section) === null, createHere: true }, search: build(true).filter((item) => item.sections.length > 0) };
}

/**
 * The free app's underline tabs (founder's layout reference, 18 Dec 2026): the open tab's pages, one tab each (Home: Dashboard, Activity, Communities; the
 * others: all their pages). Each tab is a section of one page, so the shared section row draws plain tabs with no page menu. Home's "Discover communities"
 * page is Discover's own Communities chip and is left out here.
 */
export function freeTabRow(tab: PhoneTab): PhoneTab {
  const items = tab.sections.flatMap((section) => section.items).filter((item) => !(tab.id === "home" && item.id === "discoverCommunities"))
    .map((item): NavItem => tab.id === "home" && item.id === "yours" ? { ...item, label: "communities" } : item.id === "learning" ? { ...item, label: "phoneMyLearning" } : item);
  return { ...tab, sections: items.map((item): PhoneSection => ({ id: item.id, label: item.label, items: [item], href: item.href, active: item.active })) };
}

/**
 * Where the earlier free menu (flag off) shows its +: the main screens, not Home > Communities or Library > Learning (the prototype leaves them out). The unified
 * menu shows the + on every signed-in screen (founder's navigation reference, 19 Dec 2026): a reminder and a prayer can always be created.
 */
export function freeCreateEligible(tab: Pick<PhoneTab, "id"> | null, section: PhoneSection | null): boolean {
  if (!tab || !section) return false;
  // Nor Library > Learning and Resources, Discover's pages or the Bible: the earlier menu never had a + there.
  return section.id !== "communities" && !section.items.some((item) => item.active && ["learning", "resources", "read", "all", "community", "course", "product"].includes(item.id));
}
/** What a free account can create, read by the page (server) from data that already exists: joined communities whose forum lets this person post. */
export type FreeCreateOptions = { communities: readonly { slug: string; name: string; categoryId: string }[]; /** Communities where a private message can start. */ message?: readonly { slug: string; name: string }[] };
/**
 * The personal + sheet's own rows (missing-screens reference, Personal → Create), in its order, each a form over an existing service: a private note, a private
 * message to a member of one of the person's communities (only when there is one), a private prayer, a personal reminder and a personal event (the calendar's form). Bookmark has
 * nothing to save to yet.
 */
export function personalCreateGroup(message: FreeCreateOptions["message"] = []): PhoneCreateGroup {
  const items: PhoneCreateItem[] = [
    { id: "personalNote", label: "createNote", icon: NotebookPen, href: "/account/notes", active: false, tone: 3, quick: { kind: "myNote", tenantId: "" } },
    ...(message.length ? [{ id: "newMessage", label: "createNewMessage" as const, icon: MessageSquareText, href: "/account/connect", active: false, tone: 0 as const, quick: { kind: "message" as const, tenantId: "", communities: message } }] : []),
    { id: "prayer", label: "createPrayer", icon: HeartHandshake, href: "/account/prayer", active: false, tone: 2, quick: { kind: "prayer", tenantId: "" } },
    { id: "personalReminder", label: "createReminder", icon: AlarmClock, href: "/account/calendar", active: false, tone: 1, quick: { kind: "myReminder", tenantId: "" } },
    // The calendar's own "New event" form.
    { id: "personalEvent", label: "createPersonalEvent", icon: CalendarDays, href: "/account/calendar?new=1", active: false, tone: 0 },
  ];
  return { id: "personal", label: "createPersonal", items };
}
/**
 * The free + sheet's groups. A community post opens that community's forum with its existing composer open on a category the person may post in
 * (`?new=<category>`, the forum's own entry point). One pill per community, named by the community.
 */
export function freeCreateGroups({ communities }: FreeCreateOptions): PhoneCreateGroup[] {
  if (!communities.length) return [];
  return [{ id: "communityPost", label: "createCommunityPost", items: communities.map((community, index) => ({ id: `post-${community.slug}`, label: "createCommunityPost", text: community.name,
    icon: MessagesSquare, href: `/communities/${encodeURIComponent(community.slug)}/forum?new=${encodeURIComponent(community.categoryId)}`, active: false, tone: (index % 4) as PhoneCreateTone })) }];
}

/** The section accent cycle (Harvest Mobile): sage, blue, violet, sand, repeating. Rose is for covers only and is not in the cycle. */
export const SECTION_ACCENT_CYCLE = ["sage", "blue", "violet", "sand"] as const;
export type SectionAccentName = typeof SECTION_ACCENT_CYCLE[number];
/** Literal class names (so Tailwind generates them) for an accent's icon ink and soft fill. Text keeps the normal text colour. */
export const sectionAccentClasses: Record<SectionAccentName, { icon: string; soft: string }> = {
  sage: { icon: "text-accent-sage", soft: "bg-accent-sage-soft" },
  blue: { icon: "text-accent-blue", soft: "bg-accent-blue-soft" },
  violet: { icon: "text-accent-violet", soft: "bg-accent-violet-soft" },
  sand: { icon: "text-accent-sand", soft: "bg-accent-sand-soft" },
};
/** The accent for the item at `index` (0-based) in a row of section pills, page pills, create-menu kinds or hold-menu rows. */
export function sectionAccent(index: number): SectionAccentName {
  const length = SECTION_ACCENT_CYCLE.length;
  return SECTION_ACCENT_CYCLE[((Math.trunc(index) % length) + length) % length];
}
