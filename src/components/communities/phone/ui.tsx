"use client";
/** Primitives for the community phone screens (founder mockup, docs/design/communities-phone/community-reference.html): its icon set, avatars and bottom sheet. Styles: community-phone.css. */
import { keepForToast } from "@/components/ui/keep-for-toast";
import * as React from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import "./community-phone.css";
import { cn } from "@/lib/utils";
import { memberInitials } from "@/lib/community-members";
import { communityPhone } from "@/lib/theme-registry";

export const paths = {
  back: "M20 12H4m7-7-7 7 7 7", right: "m9 5 7 7-7 7", down: "m6 9 6 6 6-6", close: "M6 6l12 12M6 18 18 6", plus: "M12 5v14M5 12h14", check: "m5 12 4 4L19 6",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  leaf: "M12 22v-8C12 6 17 4 22 4c0 8-4 10-10 10ZM12 17C12 10 8 8 2 8c0 7 4 9 10 9ZM6 22h12",
  chat: "M21 11a9 9 0 0 1-12 8.5L3 21l1.5-6A9 9 0 1 1 21 11Z",
  forum: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM7 9h10M7 13h7",
  calendar: "M5 5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 2v6m10-6v6M3 11h18M8 15h2m4 0h2M8 18h2",
  mail: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 6l9 7 9-7",
  heart: "M20 5a5 5 0 0 0-8 1 5 5 0 0 0-8-1c-5 5 1 11 8 16 7-5 13-11 8-16Z",
  people: "M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2a7 7 0 0 1 14 0v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 6",
  trophy: "M6 4h12v5a6 6 0 0 1-12 0ZM6 6H3v1a3 3 0 0 0 3 3m12-4h3v1a3 3 0 0 1-3 3M12 15v5m-4 1h8",
  book: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v15",
  announce: "M3 8h5l12-5v17L8 15H3ZM8 8v7m-3 0 2 6h4l-2-6",
  bell: "M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  shield: "M12 2 3 6v6c0 5 5 9 9 10 4-1 9-5 9-10V6ZM8 12l3 3 5-6",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  pen: "M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M17 3l4 4L11 17l-5 1 1-5ZM15 5l4 4",
  pin: "m14 3 7 7-3 1-4 4 1 4-10-10 4 1 4-4ZM9 15l-6 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  map: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  send: "M22 2 7 17M22 2l-7 20-4-9-9-4Z",
  copy: "M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM15 5V3H3v13h1",
  home: "M3 10l9-8 9 8v10H15v-7H9v7H3Z",
  course: "M2 9l10-5 10 5-10 5ZM6 11v6q6 5 12 0v-6m4-2v8",
  video: "M4 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM17 10l5-3v10l-5-3",
  box: "M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10M7 5l9 5",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  play: "M8 5v14l11-7Z", more: "M5 12h.2M12 12h.2M19 12h.2",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z",
  edit: "M3 6h5m4 0h9M3 12h10m4 0h4M3 18h4m4 0h10M8 4v4m9 2v4M7 16v4",
} as const;
export type IconName = keyof typeof paths;

export function Ic({ name, className }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("cp-svg", className)}><path strokeWidth={name === "more" ? 3.6 : undefined} d={paths[name]} /></svg>;
}

/** The mockup's avatar tints (src/lib/theme-registry.ts), picked by a stable hash of the person's id. */
const hash = (value: string) => [...value].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
export function Ava({ id, name, online, className }: { id: string; name: string; online?: boolean; className?: string }) {
  const [light, dark] = [communityPhone.avatars[hash(id) % 8], communityPhone.avatarsNight[hash(id) % 8]];
  return <span aria-hidden="true" className={cn("cp-ava", online && "cp-online", className)} style={{ "--a-bg": light[0], "--a-fg": light[1], "--a-dbg": dark[0], "--a-dfg": dark[1] } as React.CSSProperties}>{memberInitials(name)}</span>;
}

export function Section({ title, right }: { title: string; right?: React.ReactNode }) {
  return <div className="cp-section"><h2 style={{ font: "inherit", letterSpacing: "inherit", margin: 0 }}>{title}</h2>{right}</div>;
}

/** A sheet row: a link when it has an href, else a button. `icon` leads, a chevron trails (the mockup's `item`). */
export function Row({ icon, title, desc, href, onClick, trailing }: { icon?: IconName; title: React.ReactNode; desc?: React.ReactNode; href?: string; onClick?: () => void; trailing?: React.ReactNode }) {
  const body = <>{icon && <Ic name={icon} />}<span className="cp-grow"><strong>{title}</strong>{desc ? <small className="cp-small">{desc}</small> : null}</span>{trailing ?? <Ic name="right" />}</>;
  return href ? <Link href={href} prefetch={false} className="cp-item cp-btn" onClick={onClick}>{body}</Link> : <button type="button" className="cp-item cp-btn" onClick={onClick}>{body}</button>;
}

export function Empty({ icon = "chat", title, desc }: { icon?: IconName; title: string; desc: string }) {
  return <div className="cp-card cp-empty"><Ic name={icon} /><h3 className="cp-h3">{title}</h3>{desc && <p className="cp-p">{desc}</p>}</div>;
}

/** The mockup's bottom sheet (24px top radius, handle, title and close) on the shared dialog primitive, so focus, Escape and the scroll lock come with it. */
export function PhoneSheet({ open, onOpenChange, title, closeLabel, children, full }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; closeLabel: string; children: React.ReactNode; full?: boolean }) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="cp cp-shade" />
      <Dialog.Content className={cn("cp cp-sheet", full && "cp-sheetFull")} aria-describedby={undefined} onInteractOutside={keepForToast}>
        <div className="cp-handle" aria-hidden="true" />
        <div className="cp-between cp-sheetHead">
          <Dialog.Title className="cp-h2">{title}</Dialog.Title>
          <Dialog.Close className="cp-btn cp-icon" aria-label={closeLabel}><Ic name="close" /></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
