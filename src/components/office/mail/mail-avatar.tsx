/** Harvest-owned: the initials circle of the mail screens. Six clear colours; the same person always gets the same one, whether a screen knows their name or only their address. */
import { createContext, useContext } from "react";
import { Star } from "lucide-react";
import { mailAvatarColors, mailAvatarInk, mailFileColors, mailStarColor } from "@/lib/theme-registry";
import { initials, mailTone } from "@/lib/office/mail-people";
import { cn } from "@/lib/utils";

export function MailAvatar({ label, self = false, className }: { label: string; /** The mailbox's own owner ("You"): their own initials. */ self?: boolean; className?: string }) {
  const own = useContext(OwnName), who = self && own ? own : label;
  return <span aria-hidden="true" data-mail-avatar={mailTone(who)} style={{ background: mailAvatarColors[mailTone(who) - 1], color: mailAvatarInk }} className={cn("grid size-11 shrink-0 place-items-center rounded-full text-[15px] font-semibold", className)}>{initials(who)}</span>;
}

/** The signed-in person's name, for their own initials. */
export const OwnName = createContext("");

// A kept file of a saved draft has only its name: the same kinds, by ending.
const endings: Record<string, string> = { jpg: "IMG", jpeg: "IMG", png: "IMG", gif: "IMG", webp: "IMG", heic: "IMG", doc: "DOC", docx: "DOC", xls: "XLS", xlsx: "XLS", csv: "XLS", ppt: "PPT", pptx: "PPT", zip: "ZIP" };
const kinds: [RegExp, string][] = [[/pdf$/i, "PDF"], [/(sheet|excel|csv)/i, "XLS"], [/(word|document|msword)/i, "DOC"], [/^image\//i, "IMG"], [/(zip|compressed)/i, "ZIP"], [/(presentation|powerpoint)/i, "PPT"]];
/** The small solid tile naming a file's kind. */
export function FileKind({ name, mimeType, className }: { name: string; mimeType: string; className?: string }) {
  const kind = kinds.find(([pattern]) => pattern.test(mimeType))?.[1] ?? (name.includes(".") ? endings[name.split(".").at(-1)!.toLowerCase()] ?? name.split(".").at(-1)!.slice(0, 3).toUpperCase() : "FILE");
  const color = mailFileColors[kind as keyof typeof mailFileColors] ?? mailFileColors.OTHER;
  return <span aria-hidden="true" data-file-kind={kind} style={{ background: color, color: mailAvatarInk }} className={cn("grid size-7 shrink-0 place-items-center rounded-md text-xs font-bold", className)}>{kind}</span>;
}

/** The star of a conversation: amber when set, an outline when not (menus). */
export function MailStar({ on = true, className, ...rest }: React.ComponentProps<typeof Star> & { on?: boolean }) {
  return <Star className={className} style={on ? { color: mailStarColor, fill: mailStarColor } : undefined} data-mail-star={on ? "on" : "off"} {...rest} />;
}
