export type ServingTeam = { roleId: string; name: string; projectId: string | null; project: string | null };
export type ServingChoices = { teams: ServingTeam[]; projects: { id: string; name: string }[] };
export type Serving = { tenantId: string; link: string };
/** This browser remembers, per project draft, the person who is to be added to it once it is created. */
export const draftPersonKey = (draftId: string) => `harvest:draft-person:${draftId}`;
