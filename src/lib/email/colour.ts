/** Colour arithmetic for the email: contrast, readable text on a colour and mixes of the ministry's colour. */
import { emailColors as K } from "./email-theme-registry";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast ratio of two six-digit colours. */
export function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
/** Readable ink on a colour: white, near-black or, for the few colours neither suits, black. One of them always reaches 4.5:1. */
export function onColor(hex: string) {
  return contrast(K.white, hex) >= 4.5 ? K.white : contrast(K.black, hex) >= 4.5 ? K.black : K.pureBlack;
}
/** `hex` moved toward `into` (amount 0..1). */
export function shade(hex: string, into: string, amount: number) {
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + parseInt(into.slice(i, i + 2), 16) * amount).toString(16).padStart(2, "0");
  return "#" + mix(1) + mix(3) + mix(5);
}
/** A brand colour used as text on `background`: unchanged when it reads there (4.5:1), otherwise the same hue moved toward black or white until it does. */
export function readable(hex: string, background: string) {
  const toward = contrast(K.black, background) > contrast(K.white, background) ? K.black : K.white;
  for (let step = 0; step < 20; step++) { const colour = step ? shade(hex, toward, step / 20) : hex; if (contrast(colour, background) >= 4.5) return colour; }
  return toward;
}
/** Mix a colour toward white (amount 0..1). */
export const tint = (hex: string, amount: number) => shade(hex, K.white, amount);
/** The ministry's colour deepened, for the round mark beside its name. */
export const deep = (hex: string) => shade(hex, K.black, 0.32);
/** A shape in `hex` on `behind`: unchanged while its contrast is at least `keep`, otherwise the same hue moved until it reaches `target`. */
export function seen(hex: string, behind: string, keep = 2, target = 3) {
  if (contrast(hex, behind) >= keep) return hex;
  const toward = contrast(K.pureBlack, behind) > contrast(K.white, behind) ? K.pureBlack : K.white;
  for (let step = 1; step < 20; step++) { const colour = shade(hex, toward, step / 20); if (contrast(colour, behind) >= target) return colour; }
  return toward;
}
/** The first of the email's inks that reads on a background someone chose. */
export function inkOn(background: string, ...preferred: string[]) {
  return preferred.find((colour) => contrast(colour, background) >= 4.5) ?? onColor(background);
}
/** A button keeps the ministry's colour unless it all but disappears on what is behind it, and then moves only as far as it must (its words carry it). */
export const buttonOn = (hex: string, behind: string) => seen(hex, behind, 1.25, 1.6);
/** The fill of a button in the ministry's colour: the colour itself when its words reach 4.5:1, otherwise the same hue deepened until white does. */
export function buttonFill(primary: string) {
  return buttonOn(contrast(K.white, primary) >= 4.5 || contrast(K.black, primary) >= 4.5 && luminance(primary) > 0.4 ? primary : readable(primary, K.white), K.white);
}
