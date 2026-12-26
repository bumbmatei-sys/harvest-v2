import type { BioDefinition } from "./link-in-bio";

/** What Settings holds for the page's header, public facts only. A page follows it wherever it stores nothing. */
export type BioSettingsIdentity = { name: string | null; bio: string | null; socials: BioDefinition["socials"]; logo: string | null; cover: string | null;
  /** A picture will show, also where this person may not read the file itself. */ hasLogo: boolean };

const socialKey = (list: BioDefinition["socials"]) => list.map((social) => `${social.network} ${social.url}`).sort().join("\n");

/** A value equal to the public one in Settings counts as following it, and is kept empty so a change there shows on the page. */
export function followSettings(definition: BioDefinition, settings: BioSettingsIdentity): BioDefinition {
  return { ...definition,
    name: definition.name.trim() === settings.name ? "" : definition.name,
    bio: definition.bio.trim() === settings.bio ? "" : definition.bio,
    socials: definition.socials.length && socialKey(definition.socials) === socialKey(settings.socials) ? [] : definition.socials };
}

/** Settings as visitors get it: nothing while a published page's ministry profile is unpublished (the facts follow the same rule). */
export function liveSettings(settings: BioSettingsIdentity, live: boolean): BioSettingsIdentity {
  return live ? settings : { name: null, bio: null, socials: [], logo: null, cover: null, hasLogo: false };
}

/** The required picture is missing only when the page has none of its own and Settings has none either. */
export const pictureMissing = (ownFileId: string | null, settings: BioSettingsIdentity) => ownFileId === null && !settings.hasLogo;
