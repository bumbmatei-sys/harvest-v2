// The files in src/i18n/words are written before every dev server and build (scripts/generate-offline.ts); the type check does not need them.
declare module "@/i18n/words/*.json" {
  const words: import("next-intl").AbstractIntlMessages;
  export default words;
}
