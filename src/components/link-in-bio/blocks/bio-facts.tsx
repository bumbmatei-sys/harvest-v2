/** Harvest-owned: the About and Service times blocks, drawn like the page's other cards. No kit code. */
export function BioAbout({ title, text, denomination }: { title: string; text: string; denomination: string }) {
  return <section aria-label={title || denomination} className="space-y-2 rounded-2xl bg-card p-4 text-card-foreground shadow-soft" data-bio-about>
    {title && <h2 className="text-base font-semibold">{title}</h2>}
    {denomination && <p className="text-sm text-muted-foreground">{denomination}</p>}
    {text && <p className="whitespace-pre-line break-words text-sm">{text}</p>}
  </section>;
}
/** A short text of the page's own, in the About card's look. */
export function BioText({ title, body }: { title: string; body: string }) {
  return <section aria-label={title || undefined} className="space-y-2 rounded-2xl bg-card p-4 text-card-foreground shadow-soft" data-bio-text>
    {title && <h2 className="text-base font-semibold">{title}</h2>}
    <p className="whitespace-pre-line break-words text-sm">{body}</p>
  </section>;
}
export function BioServices({ title, groups }: { title: string; groups: { place: string; times: string[] }[] }) {
  return <section aria-label={title || undefined} className="space-y-3 rounded-2xl bg-card p-4 text-card-foreground shadow-soft" data-bio-services>
    {title && <h2 className="text-base font-semibold">{title}</h2>}
    {groups.map((group, index) => <div key={`${group.place}-${index}`} className="space-y-1">
      {group.place && <p className="break-words text-sm font-medium">{group.place}</p>}
      <ul className="space-y-0.5 text-sm">{group.times.map((time, at) => <li key={at} className="break-words">{time}</li>)}</ul>
    </div>)}
  </section>;
}
