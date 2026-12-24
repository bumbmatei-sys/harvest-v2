# Form page: thank you and not available

Approved by the founder on 23 Dec 2026. `/f/<slug>`, phone and computer, light and dark. The drawings are made by `draw.cjs` (arguments: `src/lib/theme-registry.ts`, `src/components/cards/calm-cover.tsx`); all sizes, colors and the two pictures are in there.

## Both
- Calm landscape on top (`<CalmCover>`): `sea` for thank you, `dusk` for not available. A form with its own cover uses that picture on thank you.
- Phone: the sheet (34 px corners) starts at 296 px (thank you) or 326 px. Computer: one white card, 520 px wide, over the edge of the landscape. The picture stands half over the edge.
- The pictures are drawn in code: text as bars, no faces, `aria-hidden`, no movement.
- Buttons 52 px, the main one neutral (black in light, near-white in dark). "Made with Harvest" at the bottom.
- The whole address follows the visitor's device: light or dark, the form too.

## Thank you
- "Thank you, <first name>"; without a name "Thank you". Line: "<Ministry> has your answers."
- The form's own end title and end text replace these when the ministry wrote them.
- Ministry card: logo, name, kind and city, only from what its public page shows. Without a published page: logo and name only, and no "Visit our page".
- "Fill in again" opens an empty form. It is the main button when there is no "Visit our page".
- Focus moves to the title, so a screen reader says it.

## Not available
- "This form isn’t open", "Ask the person who shared it for a new link.", "Try again".
- The same page for every reason (unknown, not published, closed, archived). It never names the ministry or the reason.
- Too many tries is a separate line on the same page: "Try again in a few minutes".
