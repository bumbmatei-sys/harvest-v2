import { paper, tint, gold } from "./shared";

/** A card with three list rows; the first row's bullet is gold. */
export function EmptyList() {
  return <>
    <rect x="42" y="24" width="46" height="60" rx="6" style={tint} />
    <rect x="32" y="30" width="48" height="60" rx="6" style={paper} />
    <circle cx="43" cy="46" r="3.2" style={gold} />
    <path d="M51 46 H71" />
    <circle cx="43" cy="60" r="3" />
    <path d="M51 60 H67" />
    <circle cx="43" cy="74" r="3" />
    <path d="M51 74 H69" />
  </>;
}
