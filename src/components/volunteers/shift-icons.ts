import { Bell, CalendarX2, Copy, Pencil, Trash2, Undo2, UserPlus, UserX } from "lucide-react";
import type { ShiftCommand } from "./rota";

/** One icon per shift action, the same in the list's menu and on the shift. */
export const shiftIcons: Record<ShiftCommand, typeof Bell> = { edit: Pencil, assign: UserPlus, remind: Bell, duplicate: Copy, cancel: CalendarX2, delete: Trash2, decline: UserX, withdraw: Undo2 };
