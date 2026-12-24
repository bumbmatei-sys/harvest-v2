/** A person or ministry without a photo on the course and author pages: a tinted circle with dark initials, visible on light and dark sheets. */
export const noPhoto = "bg-[color-mix(in_srgb,var(--hv-tile-blue)_28%,var(--card))] font-semibold text-foreground";
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
