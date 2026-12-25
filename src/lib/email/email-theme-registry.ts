/** Email clients cannot read CSS variables, so the email renderer's literal colours live here (the only place the source guard allows them). */
export const emailColors = {
  defaultPrimary: "#176fe6", defaultAccent: "#c8963e", defaultCanvas: "#f1f3f3", formerCanvas: "#f4f1ea",
  ink: "#1a1e23", muted: "#5d636a", line: "#e7e9eb", day: "#e11d48", shadow: "0 2px 12px rgba(20,25,35,.09)", white: "#ffffff", black: "#1a1a1a", pureBlack: "#000000",
  darkCanvas: "#111214", darkCard: "#1f2023", darkPanel: "#26282c", darkBorder: "#34363b", darkQuote: "#2a2c31", darkInk: "#f3f3f5", darkMuted: "#a7abb2", playBackdrop: "rgba(0,0,0,0.7)", playFallback: "#2b2f36", verse: "#1d4258", dim: "rgba(0,0,0,.38)", playMark: "rgba(255,255,255,.94)", tileGreen: "#2e9e64", tileOrange: "#d9702b", tileViolet: "#8a63d2", tileTeal: "#2f9e8f", tileBlue: "#5b7fe8", tileGrey: "#5d636a",
  avatar: { blue: { soft: "#e6effc", ink: "#1159bd", night: "#1c3354", nightInk: "#a9ccff" }, green: { soft: "#e3efe6", ink: "#24613f", night: "#1d3a2a", nightInk: "#a6dcbd" }, clay: { soft: "#f7e8dc", ink: "#8a4b1c", night: "#43301f", nightInk: "#f0c69f" } },
  templateBlue: "#176fe6", templateBlueText: "#1159bd", templateGreen: "#1d6b4f", templateClay: "#a8431f", templateViolet: "#6b46b8", templateTeal: "#0f766e", templateRed: "#b3263f",
} as const;

/** The colours the Design drawer offers, the ones the templates are drawn in. */
export const emailSwatches = [
  { name: "blue", value: emailColors.templateBlue }, { name: "green", value: emailColors.templateGreen }, { name: "teal", value: emailColors.templateTeal },
  { name: "violet", value: emailColors.templateViolet }, { name: "red", value: emailColors.templateRed }, { name: "clay", value: emailColors.templateClay },
] as const;
