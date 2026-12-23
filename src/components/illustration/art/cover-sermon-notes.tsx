import { Shadow } from "./shared";

/** Sermon notes: a little piece of the app (the approved reference, shape for shape). */
export function CoverSermonNotes({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-4f46e5)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="28" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="40" y="36" width="80" height="86" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="50" y="46" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="50" y="57" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="50" y="68" width="60" height="24" rx="5" fill="var(--pic-e0e7ff)" />
    <rect x="50" y="68" width="3.5" height="24" rx="1.75" fill="var(--pic-ef4444)" />
    <rect x="59" y="74" width="42" height="4" rx="2.0" fill="var(--pic-6366f1)" />
    <rect x="59" y="83" width="28" height="4" rx="2.0" fill="var(--pic-a5b4fc)" />
    <rect x="50" y="100" width="58" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="50" y="109" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
