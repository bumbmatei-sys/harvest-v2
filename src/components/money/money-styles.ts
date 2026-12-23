/**
 * Finance and Project budget colours (founder mockup docs/design/money/money-reference.html). Every value is an alias of a shared semantic token, so
 * each theme and mode recolours the screen; the Original theme's tokens are the default look. Gifts and money in use success; expenses and overspending use
 * destructive. Scoped to the screen and its sheets; the screen renders this beside its markup.
 */
const tokens: Record<string, string> = {
  "--money-page": "var(--surface)", "--money-card": "var(--surface-card)", "--money-line": "var(--border-default)", "--money-soft": "var(--border-hairline)",
  "--money-text": "var(--text-strong)", "--money-muted": "var(--text-muted)", "--money-green": "var(--success)", "--money-red": "var(--destructive)",
  "--money-green-bg": "color-mix(in srgb, var(--success) 12%, var(--surface-card))", "--money-red-bg": "color-mix(in srgb, var(--destructive) 10%, var(--surface-card))",
  "--money-blue": "var(--primary)", "--money-link": "color-mix(in srgb, var(--primary) 62%, var(--text-strong))", "--money-on-blue": "var(--primary-foreground)", "--money-bar": "var(--primary)", "--money-over": "var(--destructive)",
  "--money-track": "color-mix(in srgb, var(--text-strong) 9%, var(--surface-card))", "--money-hint-bg": "color-mix(in srgb, var(--primary) 9%, var(--surface-card))",
  "--money-hint": "color-mix(in srgb, var(--primary) 60%, var(--text-strong))", "--money-chip": "var(--hv-chip-active, var(--surface-chip))", "--money-avatar-bg": "var(--accent-blue-soft)",
  "--money-avatar": "var(--accent-blue)", "--money-input": "var(--control-border)", "--money-pill": "color-mix(in srgb, var(--surface-card) 96%, transparent)",
  "--money-shadow": "var(--shadow-soft)",
};
/** Money has no floating add button on the phone (founder, 18 Dec 2026): its + is in the top row, so the shell's floating one is hidden while this screen is open. */
// The sheets and dialogs are drawn outside the screen (a portal), so they take the same colours by their own marker.
export const moneyStyles = `[data-money-screen],[data-money-sheet]{${Object.entries(tokens).map(([name, value]) => `${name}:${value}`).join(";")}}`;
