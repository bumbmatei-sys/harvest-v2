export const campaignTypes = ["evangelistic_crusade", "mission_trip", "conference", "local_outreach", "fundraiser", "church_planting", "course_launch", "custom_project"] as const;
export const campaignStructures = ["single", "multi", "online_hybrid"] as const;
/** The one Place line of a project: city and country together. */
export const placeLine = (cityRegion: string | null, country: string | null) => [cityRegion, country].filter(Boolean).join(", ") || null;
export const CAMPAIGN_PAGE_SIZE = 20;
/** Share of a project's live non-milestone tasks done, rounded to a whole percent; null when there are no tasks so no misleading 0% is shown. */
export const taskPercent = (done: number, total: number): number | null => total > 0 ? Math.round((done / total) * 100) : null;
