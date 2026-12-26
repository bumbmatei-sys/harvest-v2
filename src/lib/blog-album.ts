import { z } from "zod";

/** A mission report's album: an article holds up to fifty photos, each with an optional caption. The order of the list is the order shown. */
export const albumLimits = { photos: 50, caption: 300, bytes: 10 * 1024 * 1024, /** Photos are made this small on the device before they are sent. */ edge: 2560 } as const;
export const albumInput = z.object({
  photos: z.array(z.object({ fileId: z.uuid(), caption: z.string().trim().max(albumLimits.caption).refine((value) => value.isWellFormed() && !value.includes("\u0000")) }).strict()).max(albumLimits.photos)
    .refine((list) => new Set(list.map((photo) => photo.fileId)).size === list.length),
  /** Answers "Did everyone named or shown agree?": needed to add photos to an article that is already published. */
  namesChecked: z.boolean().optional(),
  /** The `rev` of the list this one was made from: a save over a list that changed meanwhile is refused. */
  rev: z.string().max(64),
}).strict();
export type AlbumPhoto = { fileId: string; caption: string; name: string };
export type Album = { rev: string; photos: AlbumPhoto[]; project: { id: string; name: string } | null };
export type PublicAlbum = { photos: { id: string; caption: string }[]; project: string | null };
