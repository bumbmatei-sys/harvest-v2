import type { IllustrationName } from "@/components/illustration/illustrations";
import type { TemplateId } from "@/lib/crm-forms";

/** One cover picture per starter form, from the shared illustration system; the blank form uses the blank sheet. */
export const templateCover: Record<TemplateId | "scratch", IllustrationName> = {
  prayer: "coverPrayerRequest", event: "coverEventInvite", volunteer: "coverVolunteer", feedback: "coverSignUp", visitor: "coverSignUp", contact: "coverSignUp", scratch: "coverBlank",
};
