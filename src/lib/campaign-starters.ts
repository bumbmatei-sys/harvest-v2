import type { campaignTypes } from "./campaigns";
import type { DepartmentKey } from "./campaign-wizard";

/**
 * Starter milestones and tasks a project type suggests (workflows PRD, templates). They are previewed on the wizard's last step, where any can be
 * unticked, and made once when the project is created. `daysBefore` counts back from the start date; with no start date they have no due date.
 * Names are messages under `CampaignStarters`.
 */
type Starter = { key: string; department: DepartmentKey; milestone?: true; daysBefore: number };
const starter = (key: string, department: DepartmentKey, daysBefore: number) => ({ key, department, daysBefore });
const milestone = (key: string, department: DepartmentKey, daysBefore: number) => ({ key, department, daysBefore, milestone: true as const });

export const campaignStarters: Record<typeof campaignTypes[number], readonly Starter[]> = {
  evangelistic_crusade: [
    milestone("venue_confirmed", "campaign_leadership", 60), milestone("publicity_starts", "marketing_media", 30), milestone("volunteers_trained", "volunteers", 14),
    starter("book_venue", "logistics_equipment", 75), starter("prayer_plan", "prayer_intercession", 60), starter("invite_churches", "church_mobilization", 45),
    starter("plan_follow_up", "discipleship_follow_up", 14),
  ],
  mission_trip: [
    milestone("travel_booked", "transportation_hospitality", 45), milestone("funds_raised", "finance_fundraising", 30),
    starter("travel_documents", "campaign_leadership", 90), starter("partner_update", "marketing_media", 30), starter("packing_list", "logistics_equipment", 7),
  ],
  conference: [
    milestone("registration_opens", "marketing_media", 60), milestone("programme_final", "worship_production", 30),
    starter("invite_speakers", "campaign_leadership", 90), starter("volunteer_rota", "volunteers", 14), starter("safety_check", "security_medical", 7),
  ],
  local_outreach: [
    milestone("outreach_day", "campaign_leadership", 0),
    starter("pick_location", "evangelistic_outreach", 21), starter("recruit_team", "volunteers", 14), starter("follow_up_plan", "discipleship_follow_up", 7),
  ],
  fundraiser: [
    milestone("goal_set", "campaign_leadership", 45), milestone("giving_page_ready", "finance_fundraising", 30),
    starter("write_story", "marketing_media", 35), starter("partner_update", "marketing_media", 14), starter("track_expenses", "finance_fundraising", 7),
    starter("progress_report", "campaign_leadership", 0),
  ],
  church_planting: [
    milestone("core_team", "volunteers", 90), milestone("first_gathering", "campaign_leadership", 0),
    starter("set_budget", "finance_fundraising", 75), starter("visit_area", "evangelistic_outreach", 60), starter("prayer_plan", "prayer_intercession", 45),
    starter("invite_churches", "church_mobilization", 45), starter("follow_up_plan", "discipleship_follow_up", 14),
  ],
  course_launch: [
    milestone("curriculum_ready", "campaign_leadership", 30), milestone("course_published", "marketing_media", 7),
    starter("course_page", "marketing_media", 21), starter("announce_course", "marketing_media", 7), starter("start_discussion", "discipleship_follow_up", 3),
    starter("welcome_students", "discipleship_follow_up", 0),
  ],
  custom_project: [milestone("kickoff", "campaign_leadership", 0), starter("set_goals", "campaign_leadership", 14), starter("assign_roles", "campaign_leadership", 7)],
};

/** The starters a draft offers: its type's, for the departments it includes. */
export function startersFor(type: typeof campaignTypes[number] | null | undefined, departments: readonly string[]) {
  return type ? campaignStarters[type].filter((item) => departments.includes(item.department)) : [];
}

/** What stays unticked: the person's own choice, plus, when the plan has less room than that, the last ticked tasks. Milestones never count. */
export function unticked(starters: readonly Starter[], skipped: readonly string[], room: number | null | undefined) {
  let left = room ?? Infinity;
  return starters.filter((item) => skipped.includes(item.key) || (!item.milestone && left-- <= 0)).map((item) => item.key);
}
