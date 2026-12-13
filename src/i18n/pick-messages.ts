import type { AbstractIntlMessages } from "next-intl";

/** The parts of the catalogue at these dotted paths ("Crm", "SocialPublish.planner"), in the catalogue's own shape. Unknown paths are skipped. */
export function pickMessages(messages: AbstractIntlMessages, paths: readonly string[]): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const path of paths) {
    const parts = path.split(".");
    let source: AbstractIntlMessages | string | undefined = messages;
    for (const part of parts) source = typeof source === "object" && source !== null && Object.hasOwn(source, part) ? source[part] : undefined;
    if (source === undefined) continue;
    let target = picked;
    parts.slice(0, -1).forEach((part) => {
      const next = target[part];
      target = (target[part] = typeof next === "object" && next !== null ? next : {}) as AbstractIntlMessages;
    });
    target[parts[parts.length - 1]] = source;
  }
  return picked;
}

/** Both sets of messages, the second added into the first at every level (neither is changed). */
export function mergeMessages(base: AbstractIntlMessages, added: AbstractIntlMessages): AbstractIntlMessages {
  const merged: AbstractIntlMessages = { ...base };
  for (const [key, value] of Object.entries(added)) {
    const existing = merged[key];
    merged[key] = typeof existing === "object" && existing !== null && typeof value === "object" && value !== null ? mergeMessages(existing, value) : value;
  }
  return merged;
}
