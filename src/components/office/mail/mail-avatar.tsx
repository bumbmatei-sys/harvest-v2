/** Harvest-owned: the initials circle of the mail screens, in the app's own four avatar colours (the same person always gets the same one). */
import { avatarTone } from "@/lib/avatar-tone";
import { initials } from "@/lib/office/mail-people";
import { cn } from "@/lib/utils";

export function MailAvatar({ label, id, className }: { label: string; /** What the colour follows: the address where there is one. */ id?: string; className?: string }) {
  const tone = avatarTone((id || label).toLowerCase());
  return <span aria-hidden="true" data-mail-avatar={tone} className={cn("grid size-11 shrink-0 place-items-center rounded-full text-[15px] font-semibold", className)}>{initials(label)}</span>;
}

const kinds: [RegExp, string][] = [[/pdf$/i, "PDF"], [/(sheet|excel|csv)/i, "XLS"], [/(word|document|msword)/i, "DOC"], [/^image\//i, "IMG"], [/(zip|compressed)/i, "ZIP"], [/(presentation|powerpoint)/i, "PPT"]];
/** The small coloured tile naming a file's kind. */
export function FileKind({ name, mimeType, className }: { name: string; mimeType: string; className?: string }) {
  const kind = kinds.find(([pattern]) => pattern.test(mimeType))?.[1] ?? (name.includes(".") ? name.split(".").at(-1)!.slice(0, 3).toUpperCase() : "FILE");
  return <span aria-hidden="true" data-file-kind={kind} className={cn("grid size-7 shrink-0 place-items-center rounded-md text-xs font-bold", className)}>{kind}</span>;
}
