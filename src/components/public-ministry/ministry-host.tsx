import { firstCharacter } from "@/lib/initials";

/** The ministry's picture and name, as at the top of its public event page. A link to its public page where there is one. */
export function MinistryHost({ name, logoUrl, href }: { name: string; logoUrl: string | null; href?: string }) {
  const mark = <>
    {/* eslint-disable-next-line @next/next/no-img-element -- the ministry's published logo */}
    {logoUrl ? <img src={logoUrl} alt="" className="size-7 shrink-0 rounded-full object-cover" /> : <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{firstCharacter(name.trim()).toUpperCase()}</span>}
    <span className="truncate text-sm font-semibold">{name}</span>
  </>;
  if (href) return <a href={href} data-ministry-host="" className="flex min-h-11 w-fit max-w-full min-w-0 items-center gap-2 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{mark}</a>;
  return <div data-ministry-host="" className="flex min-w-0 items-center gap-2">{mark}</div>;
}
