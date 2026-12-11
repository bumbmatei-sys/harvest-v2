import { paper, gold } from "./shared";

/** A target with a gold centre and an arrow at rest in it; shown before an objective is chosen. */
export function AdObjective() {
  return <>
    <circle cx="56" cy="64" r="28" style={paper} />
    <circle cx="56" cy="64" r="18" />
    <circle cx="56" cy="64" r="7.5" style={gold} />
    <path d="M60 60 L86 34" />
    <path d="M80 32 L88 32 L88 40" />
  </>;
}
