/** Photos from a trip's team: at most 40 a person and 300 a trip, re-made on the device (the location goes) before they are sent. */
export const teamLimits = { person: 40, trip: 300, bytes: 4 * 1024 * 1024, edge: 2048 } as const;
export type TeamTrip = { ministryId: string; ministryName: string; campaignId: string; name: string; photos: number };
export type TeamAlbum = { name: string; ministryName: string; photos: { id: string }[] };
/** A team photo as staff choose it: who added it (first name), and whether it is in this report's album. */
export type TeamChoice = { id: string; by: string; chosen: boolean };
