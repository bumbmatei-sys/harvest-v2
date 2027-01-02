/**
 * The phone shell's icons, in one place so the set can be swapped here alone (founder, 22 Dec 2026: rounder icons in the bottom bar).
 * - Every icon but Home: Hugeicons free, "stroke rounded" (@hugeicons/core-free-icons 4.5.1 with @hugeicons/react, MIT), imported one by one.
 * - Home: "home-smile-linear" from Solar by 480 Design, CC BY 4.0 (https://icon-sets.iconify.design/solar/), stroke adjusted.
 */
import { forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Bell, createLucideIcon } from "lucide-react";
import UserIcon from "@hugeicons/core-free-icons/UserIcon";
import Logout01Icon from "@hugeicons/core-free-icons/Logout01Icon";
import LiveStreaming01Icon from "@hugeicons/core-free-icons/LiveStreaming01Icon";
import MessageMultiple01Icon from "@hugeicons/core-free-icons/MessageMultiple01Icon";
import Award01Icon from "@hugeicons/core-free-icons/Award01Icon";
import InformationCircleIcon from "@hugeicons/core-free-icons/InformationCircleIcon";
import SecurityCheckIcon from "@hugeicons/core-free-icons/SecurityCheckIcon";
import Briefcase01Icon from "@hugeicons/core-free-icons/Briefcase01Icon";
import Wallet01Icon from "@hugeicons/core-free-icons/Wallet01Icon";
import Megaphone01Icon from "@hugeicons/core-free-icons/Megaphone01Icon";
import ClipboardListIcon from "@hugeicons/core-free-icons/ClipboardListIcon";
import ShoppingBag01Icon from "@hugeicons/core-free-icons/ShoppingBag01Icon";
import Building03Icon from "@hugeicons/core-free-icons/Building03Icon";
import WorkflowSquare01Icon from "@hugeicons/core-free-icons/WorkflowSquare01Icon";
import AlarmClockIcon from "@hugeicons/core-free-icons/AlarmClockIcon";
import Analytics01Icon from "@hugeicons/core-free-icons/Analytics01Icon";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowUp01Icon from "@hugeicons/core-free-icons/ArrowUp01Icon";
import Book02Icon from "@hugeicons/core-free-icons/Book02Icon";
import BookCheckIcon from "@hugeicons/core-free-icons/BookCheckIcon";
import BookOpen02Icon from "@hugeicons/core-free-icons/BookOpen02Icon";
import Bookmark02Icon from "@hugeicons/core-free-icons/Bookmark02Icon";
import LibraryBigIcon from "@hugeicons/core-free-icons/LibraryBigIcon";
import BubbleChatIcon from "@hugeicons/core-free-icons/BubbleChatIcon";
import Calendar03Icon from "@hugeicons/core-free-icons/Calendar03Icon";
import CalendarCheck01Icon from "@hugeicons/core-free-icons/CalendarCheck01Icon";
import ChartColumnIcon from "@hugeicons/core-free-icons/ChartColumnIcon";
import Chatting01Icon from "@hugeicons/core-free-icons/Chatting01Icon";
import ChurchIcon from "@hugeicons/core-free-icons/ChurchIcon";
import DiscoverCircleIcon from "@hugeicons/core-free-icons/DiscoverCircleIcon";
import ClipboardCheckIcon from "@hugeicons/core-free-icons/ClipboardCheckIcon";
import Activity01Icon from "@hugeicons/core-free-icons/Activity01Icon";
import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon";
import DashboardSquare01Icon from "@hugeicons/core-free-icons/DashboardSquare01Icon";
import DollarCircleIcon from "@hugeicons/core-free-icons/DollarCircleIcon";
import FavouriteIcon from "@hugeicons/core-free-icons/FavouriteIcon";
import File02Icon from "@hugeicons/core-free-icons/File02Icon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import FolderKanbanIcon from "@hugeicons/core-free-icons/FolderKanbanIcon";
import Globe02Icon from "@hugeicons/core-free-icons/Globe02Icon";
import HandHeartIcon from "@hugeicons/core-free-icons/HandHeartIcon";
import HeartHandshakeIcon from "@hugeicons/core-free-icons/HeartHandshakeIcon";
import InboxIcon from "@hugeicons/core-free-icons/InboxIcon";
import Mail01Icon from "@hugeicons/core-free-icons/Mail01Icon";
import Mortarboard01Icon from "@hugeicons/core-free-icons/Mortarboard01Icon";
import NoteEditIcon from "@hugeicons/core-free-icons/NoteEditIcon";
import Notebook01Icon from "@hugeicons/core-free-icons/Notebook01Icon";
import PlusSignIcon from "@hugeicons/core-free-icons/PlusSignIcon";
import QrCodeIcon from "@hugeicons/core-free-icons/QrCodeIcon";
import SentIcon from "@hugeicons/core-free-icons/SentIcon";
import Settings01Icon from "@hugeicons/core-free-icons/Settings01Icon";
import Store01Icon from "@hugeicons/core-free-icons/Store01Icon";
import Task01Icon from "@hugeicons/core-free-icons/Task01Icon";
import UserAdd01Icon from "@hugeicons/core-free-icons/UserAdd01Icon";
import UserMultiple02Icon from "@hugeicons/core-free-icons/UserMultiple02Icon";

export type AppIcon = ForwardRefExoticComponent<Omit<SVGProps<SVGSVGElement>, "ref" | "strokeWidth"> & { strokeWidth?: number } & RefAttributes<SVGSVGElement>>;

/** The one adapter: a Hugeicons drawing as a component that takes the same props as the icons it replaces, at the shell's 1.75 line. */
function icon(svg: IconSvgElement, shapes?: string): AppIcon {
  return forwardRef<SVGSVGElement, Omit<SVGProps<SVGSVGElement>, "ref" | "strokeWidth"> & { strokeWidth?: number }>(function ShellIcon({ strokeWidth = 1.75, className, ...props }, ref) {
    return <HugeiconsIcon ref={ref} icon={svg} strokeWidth={strokeWidth} aria-hidden="true" {...props} className={shapes ? `${shapes} ${className ?? ""}` : className} />;
  });
}

/** The ministry drawer's glyphs that no other part of the shell uses (the founder's twelve tiles, 30 Dec 2026). */
export const WorkspaceTileIcon = icon(Briefcase01Icon);
export const FinancesTileIcon = icon(Wallet01Icon);
export const SocialTileIcon = icon(Megaphone01Icon);
// Its outline is a filled shape already 1.5 wide, so the line the adapter adds is cut to the 0.25 that brings it to the shell's 1.75.
export const FormsTileIcon = icon(ClipboardListIcon, "[&_[fill=currentColor]]:[stroke-width:0.25]");
export const ProductsTileIcon = icon(ShoppingBag01Icon);
export const InboxMark = icon(InboxIcon);
export const PeopleIcon = icon(UserMultiple02Icon);
export const ProjectsIcon = icon(FolderKanbanIcon);
export const TasksIcon = icon(Task01Icon);
export const CalendarIcon = icon(Calendar03Icon);
export const FinanceIcon = icon(ChartColumnIcon);
export const GivingIcon = icon(FavouriteIcon);
export const SocialIcon = icon(SentIcon);
export const NewsletterIcon = icon(Mail01Icon);
export const FormsIcon = icon(NoteEditIcon);
export const CommunitiesIcon = icon(Chatting01Icon);
export const CoursesIcon = icon(Book02Icon);
export const ReadingPlansIcon = icon(BookCheckIcon);
export const StoreIcon = icon(Store01Icon);
export const EventsIcon = icon(CalendarCheck01Icon);
export const DocsIcon = icon(File02Icon);
export const FilesIcon = icon(Folder01Icon);
export const WebsiteIcon = icon(Globe02Icon);
export const ReportsIcon = icon(Analytics01Icon);
export const DiscoverIcon = icon(DiscoverCircleIcon);
export const ConnectIcon = icon(BubbleChatIcon);
export const BibleIcon = icon(BookOpen02Icon);
export const LibraryIcon = icon(LibraryBigIcon);
export const LearningIcon = icon(Mortarboard01Icon);
export const NotesIcon = icon(Notebook01Icon);
export const SavedIcon = icon(Bookmark02Icon);
export const ServingIcon = icon(HandHeartIcon);
export const PrayerIcon = icon(HeartHandshakeIcon);
export const ChurchesIcon = icon(ChurchIcon);
export const SettingsIcon = icon(Settings01Icon);
export const GridIcon = icon(DashboardSquare01Icon);
export const PersonAddIcon = icon(UserMultiple02Icon);
export const TaskAddIcon = icon(ClipboardCheckIcon);
export const ExpenseIcon = icon(DollarCircleIcon);
export const FollowUpIcon = icon(Clock01Icon);
export const ReminderIcon = icon(AlarmClockIcon);
export const ActivityIcon = icon(Activity01Icon);
export const InviteIcon = icon(UserAdd01Icon);
export const QrIcon = icon(QrCodeIcon);
export const OrganizationIcon = icon(Building03Icon);
export const PipelineIcon = icon(WorkflowSquare01Icon);
export const PlusIcon = icon(PlusSignIcon);
export const ArrowDownIcon = icon(ArrowDown01Icon);
export const ArrowUpIcon = icon(ArrowUp01Icon);
export const ProfileIcon = icon(UserIcon);
export const SignOutIcon = icon(Logout01Icon);
export const LiveIcon = icon(LiveStreaming01Icon);
export const ForumIcon = icon(MessageMultiple01Icon);
export const PointsIcon = icon(Award01Icon);
export const AboutIcon = icon(InformationCircleIcon);
export const ModerationIcon = icon(SecurityCheckIcon);
/** The desktop's bell, at the phone set's stroke (founder, 22 Dec 2026: one bell everywhere). */
export const BellIcon: AppIcon = forwardRef<SVGSVGElement, Omit<SVGProps<SVGSVGElement>, "ref" | "strokeWidth"> & { strokeWidth?: number }>(function ShellBell({ strokeWidth = 1.75, ...props }, ref) {
  return <Bell ref={ref} strokeWidth={strokeWidth} aria-hidden="true" {...props} />;
});

/** Home everywhere (dock, app grid, desktop menu). A lucide-shaped component, because the desktop navigation registry is typed as one. */
export const HomeIcon = createLucideIcon("HomeSmile", [
  ["path", { d: "M7.88403 3.86687L5.88403 5.10813C3.98695 6.28551 3.0384 6.87421 2.5192 7.82274C2 8.77128 2 9.91549 2 12.2039V13.725C2 17.6258 2 19.5763 3.17157 20.7881C4.34315 22 6.22876 22 10 22H14C17.7712 22 19.6569 22 20.8284 20.7881C22 19.5763 22 17.6258 22 13.725V12.2039C22 9.91549 22 8.77128 21.4808 7.82274C20.9616 6.87421 20.0131 6.28551 18.116 5.10812L16.116 3.86687C14.1106 2.62229 13.1079 2 12 2C10.8921 2 9.88939 2.62229 7.88403 3.86687Z", key: "walls" }],
  ["path", { d: "M9 16C9.85038 16.6303 10.8846 17 12 17C13.1154 17 14.1496 16.6303 15 16", key: "smile" }],
]);
