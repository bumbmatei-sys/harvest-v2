import { z } from "zod";

/** Pin to Home (0318): the records a member can pin. Documents use their own favourite; both show in Home's Pinned group. */
export const homePinKinds = ["person", "project", "form"] as const;
export type HomePinKind = typeof homePinKinds[number];
export const maxHomePins = 20;
export const homePinInput = z.object({ kind: z.enum(homePinKinds), id: z.uuid() }).strict();
