/** The points of a church's public venues, as the map reads them. */
export function pinsOf(locations: readonly object[]) {
  return locations.flatMap((location) => {
    const { latitude, longitude } = location as { latitude?: number | null; longitude?: number | null };
    return typeof latitude === "number" && typeof longitude === "number" ? [[longitude, latitude] as [number, number]] : [];
  });
}
