import { Gradient, Shadow } from "./shared";

/** Video views: a little piece of the app (the approved reference, shape for shape). */
export function AdVideoViews({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
      <Gradient id={`${id}-vid`} from="var(--pic-6366f1)" to="var(--pic-312e81)" diagonal />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-4f46e5)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="30" width="80" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="40" width="108" height="76" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="32" y="46" width="96" height="46" rx="6" fill={`url(#${id}-vid)`} />
    <circle cx="80" cy="69" r="12" fill="var(--pic-fff)" />
    <path d="M76.500 63 L86.500 69 L76.500 75Z" fill="var(--pic-ef4444)" stroke="var(--pic-ef4444)" strokeWidth="1.500" strokeLinejoin="round" />
    <rect x="32" y="98" width="96" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="32" y="98" width="40" height="4" rx="2.0" fill="var(--pic-ef4444)" />
    <circle cx="72" cy="100" r="4" fill="var(--pic-ef4444)" />
    <rect x="32" y="107" width="50" height="4" rx="2.0" fill="var(--pic-muted)" />
  </>;
}
