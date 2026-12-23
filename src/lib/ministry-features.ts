import type { NavFeature } from "./navigation";

/** A ministry's own switches as navigation flags, added to the server's module switches. */
export const ministryNavFeatures = (ministry: { peopleOrganizations: boolean; peoplePipelines: boolean }): NavFeature[] =>
  [...(ministry.peopleOrganizations ? [] : ["organizationsOff" as const]), ...(ministry.peoplePipelines ? [] : ["pipelinesOff" as const])];
