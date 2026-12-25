/** Email clients cannot read CSS variables, so the email renderer's literal colours live here (the only place the source guard allows them). */
export const emailColors = {
  defaultPrimary: "#1f4d3a", defaultAccent: "#c8963e", defaultCanvas: "#f1f3f3", formerCanvas: "#f4f1ea",
  ink: "#1a1e23", muted: "#5d636a", line: "#e7e9eb", day: "#e11d48", shadow: "0 2px 12px rgba(20,25,35,.09)", white: "#ffffff", black: "#1a1a1a",
  darkCanvas: "#111214", darkCard: "#1f2023", darkPanel: "#26282c", darkBorder: "#34363b", darkQuote: "#2a2c31", darkInk: "#f3f3f5", darkMuted: "#a7abb2", playBackdrop: "rgba(0,0,0,0.7)", playFallback: "#2b2f36",
} as const;
