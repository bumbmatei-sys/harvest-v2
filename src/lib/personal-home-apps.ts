import { Bell, BookOpen, Bookmark, CalendarDays, GraduationCap, Library, MessagesSquare, NotebookPen, Settings } from "lucide-react";

/** The apps a personal account can pin (the reference's personal list, mapped to screens that exist). */
export const personalHomeApps = [
  { id: "bible", href: "/bible", icon: BookOpen }, { id: "learning", href: "/account/learning", icon: GraduationCap }, { id: "notes", href: "/account/notes", icon: NotebookPen },
  { id: "saved", href: "/account/saved", icon: Bookmark }, { id: "events", href: "/account/events", icon: CalendarDays }, { id: "communities", href: "/account/communities", icon: MessagesSquare },
  { id: "resources", href: "/resources/start", icon: Library }, { id: "notifications", href: "/account/notifications", icon: Bell }, { id: "preferences", href: "/account/preferences", icon: Settings },
] as const;
export const defaultPersonalFavorites = ["bible", "learning", "notes", "saved"];
